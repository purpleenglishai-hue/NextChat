import { NextRequest, NextResponse } from "next/server";
import { getServerSideConfig } from "../config/server";
import { OPENAI_BASE_URL, ServiceProvider } from "../constant";
import { cloudflareAIGatewayUrl } from "../utils/cloudflare";
import { getModelProvider, isModelNotavailableInServer } from "../utils/model";

const serverConfig = getServerSideConfig();
const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

function normalizeBaseUrl(url: string) {
  let normalized = url.trim();
  if (!normalized.startsWith("http")) {
    normalized = `https://${normalized}`;
  }
  if (normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

export async function requestOpenai(req: NextRequest) {
  const controller = new AbortController();

  const isAzure = req.nextUrl.pathname.includes("azure/deployments");

  const freeKey = (process.env.OPENROUTER_FREE_API_KEY || "").trim();
  const paidKey = (process.env.OPENROUTER_PAID_API_KEY || "").trim();
  const hasOpenRouterConfig = Boolean(freeKey || paidKey);

  let rawBodyText: string | null = null;
  let requestedModel = "";
  if (req.body) {
    try {
      rawBodyText = await req.text();
      const parsed = JSON.parse(rawBodyText) as { model?: string };
      requestedModel = (parsed?.model || "").trim();
    } catch {
      // Giữ nguyên rawBodyText nếu không phải JSON
    }
  }

  const tierHeader = (req.headers.get("x-ai-tier") || "").trim().toLowerCase();
  const isFreeRequest =
    tierHeader === "free" ||
    requestedModel.endsWith(":free") ||
    requestedModel === "openrouter/free";

  const selectedOpenRouterKey = isFreeRequest
    ? freeKey || paidKey
    : paidKey || freeKey;

  const useOpenRouter = !isAzure && hasOpenRouterConfig && Boolean(selectedOpenRouterKey);

  var authValue,
    authHeaderName = "";
  if (isAzure) {
    authValue =
      req.headers
        .get("Authorization")
        ?.trim()
        .replaceAll("Bearer ", "")
        .trim() ?? "";

    authHeaderName = "api-key";
  } else if (useOpenRouter) {
    authValue = `Bearer ${selectedOpenRouterKey}`;
    authHeaderName = "Authorization";
  } else {
    authValue = req.headers.get("Authorization") ?? "";
    authHeaderName = "Authorization";
  }

  let path = `${req.nextUrl.pathname}`.replaceAll("/api/openai/", "");
  if (useOpenRouter && path.startsWith("v1/")) {
    path = path.slice(3);
  }

  let baseUrl = isAzure
    ? serverConfig.azureUrl || OPENAI_BASE_URL
    : useOpenRouter
      ? process.env.OPENROUTER_BASE_URL || DEFAULT_OPENROUTER_BASE_URL
      : serverConfig.baseUrl || OPENAI_BASE_URL;

  baseUrl = normalizeBaseUrl(baseUrl);

  console.log("[Proxy] ", path);
  console.log("[Base Url]", baseUrl);
  console.log("[Provider Tier]", useOpenRouter ? (isFreeRequest ? "openrouter-free" : "openrouter-paid") : "legacy");

  const timeoutId = setTimeout(
    () => {
      controller.abort();
    },
    10 * 60 * 1000,
  );

  if (isAzure) {
    const azureApiVersion =
      req?.nextUrl?.searchParams?.get("api-version") ||
      serverConfig.azureApiVersion;
    baseUrl = baseUrl.split("/deployments").shift() as string;
    path = `${req.nextUrl.pathname.replaceAll(
      "/api/azure/",
      "",
    )}?api-version=${azureApiVersion}`;

    if (serverConfig.customModels && serverConfig.azureUrl) {
      const modelName = path.split("/")[1];
      let realDeployName = "";
      serverConfig.customModels
        .split(",")
        .filter((v) => !!v && !v.startsWith("-") && v.includes(modelName))
        .forEach((m) => {
          const [fullName, displayName] = m.split("=");
          const [_, providerName] = getModelProvider(fullName);
          if (providerName === "azure" && !displayName) {
            const [_, deployId] = (serverConfig?.azureUrl ?? "").split(
              "deployments/",
            );
            if (deployId) {
              realDeployName = deployId;
            }
          }
        });
      if (realDeployName) {
        console.log("[Replace with DeployId", realDeployName);
        path = path.replaceAll(modelName, realDeployName);
      }
    }
  }

  const fetchUrl = cloudflareAIGatewayUrl(`${baseUrl}/${path}`);
  console.log("fetchUrl", fetchUrl);
  const fetchOptions: RequestInit = {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      [authHeaderName]: authValue,
      ...(useOpenRouter
        ? {
            "HTTP-Referer": "https://sinhhai.com",
            "X-Title": "sinhHAI AI Assistant",
          }
        : serverConfig.openaiOrgId && {
            "OpenAI-Organization": serverConfig.openaiOrgId,
          }),
    },
    method: req.method,
    body: rawBodyText ?? req.body,
    // to fix #2485: https://stackoverflow.com/questions/55920957/cloudflare-worker-typeerror-one-time-use-body
    redirect: "manual",
    // @ts-ignore
    duplex: "half",
    signal: controller.signal,
  };

  // #1815 try to refuse gpt4 request
  if (serverConfig.customModels && rawBodyText) {
    try {
      const jsonBody = JSON.parse(rawBodyText) as { model?: string };

      if (
        isModelNotavailableInServer(
          serverConfig.customModels,
          jsonBody?.model as string,
          [
            ServiceProvider.OpenAI,
            ServiceProvider.Azure,
            jsonBody?.model as string,
          ],
        )
      ) {
        return NextResponse.json(
          {
            error: true,
            message: `you are not allowed to use ${jsonBody?.model} model`,
          },
          {
            status: 403,
          },
        );
      }
    } catch (e) {
      console.error("[OpenAI] gpt4 filter", e);
    }
  }

  try {
    const res = await fetch(fetchUrl, fetchOptions);

    const openaiOrganizationHeader = res.headers.get("OpenAI-Organization");

    if (serverConfig.openaiOrgId && serverConfig.openaiOrgId.trim() !== "") {
      console.log("[Org ID]", openaiOrganizationHeader);
    } else {
      console.log("[Org ID] is not set up.");
    }

    const newHeaders = new Headers(res.headers);
    newHeaders.delete("www-authenticate");
    newHeaders.set("X-Accel-Buffering", "no");

    if (!serverConfig.openaiOrgId || serverConfig.openaiOrgId.trim() === "") {
      newHeaders.delete("OpenAI-Organization");
    }

    newHeaders.delete("content-encoding");

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: newHeaders,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
