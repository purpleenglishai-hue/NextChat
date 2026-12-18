import { NextRequest, NextResponse } from "next/server";
import { getServerSideConfig } from "../config/server";
import { OPENAI_BASE_URL, ServiceProvider } from "../constant";
import { cloudflareAIGatewayUrl } from "../utils/cloudflare";
import { getModelProvider, isModelNotavailableInServer } from "../utils/model";

const serverConfig = getServerSideConfig();
const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_OPENROUTER_FREE_MODEL = "openrouter/free";

const OPENROUTER_MODEL_MAP: Record<string, string> = {
  "gpt-4.1": "openai/gpt-4.1",
  "gpt-4.1-mini": "openai/gpt-4.1-mini",
  "gpt-4.1-nano": "openai/gpt-4.1-nano",
  "gpt-4o-mini": "openai/gpt-4o-mini",
  "gpt-3.5-turbo": "openai/gpt-4o-mini",
  "gemini-2.5-flash": "google/gemini-3.8-flash",
  "gemini-2.0-flash-lite-preview-02-05": "google/gemini-3.8-flash",
  "gemini-1.5-flash-8b-latest": "google/gemini-3.8-flash",
  "gemini-3.8-flash": "google/gemini-3.8-flash",
  "gemini-4-hydrogen": "google/gemini-4-hydrogen",
  "gemini-3-flash-preview": "google/gemini-3-flash-preview",
  "claude-3-5-haiku-latest": "anthropic/claude-haiku-5.5",
  "claude-opus-5.5": "anthropic/claude-opus-5.5",
  "claude-sonnet-5.5": "anthropic/claude-sonnet-5.5",
  "claude-haiku-5.5": "anthropic/claude-haiku-5.5",
  "deepseek-chat": "deepseek/deepseek-chat",
  "deepseek-v4.1-flash-1214": "deepseek/deepseek-v4.1-flash-1214",
  "deepseek-v4.1-flash-1017": "deepseek/deepseek-v4.1-flash-1017",
  "deepseek-v4.1-flash": "deepseek/deepseek-v4.1-flash",
};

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
  let parsedBody: Record<string, unknown> | null = null;
  let requestedModel = "";

  if (req.body) {
    try {
      rawBodyText = await req.text();
      parsedBody = JSON.parse(rawBodyText) as Record<string, unknown>;
      requestedModel =
        typeof parsedBody?.model === "string" ? parsedBody.model.trim() : "";
    } catch {
      // Giữ nguyên rawBodyText nếu không phải JSON
    }
  }

  const tierHeader = (req.headers.get("x-ai-tier") || "").trim().toLowerCase();
  const isFreeModel =
    requestedModel.endsWith(":free") ||
    requestedModel === DEFAULT_OPENROUTER_FREE_MODEL;
  const isFreeRequest = tierHeader === "free" || isFreeModel;

  // Khi chưa có paidKey, ép dùng freeKey để tránh rơi vào 403 key limit $0
  const useFreeTier = isFreeRequest || !paidKey;
  const selectedOpenRouterKey = useFreeTier
    ? freeKey || paidKey
    : paidKey || freeKey;

  const useOpenRouter =
    !isAzure && hasOpenRouterConfig && Boolean(selectedOpenRouterKey);

  // Chuẩn hóa tên model cũ sang định dạng OpenRouter khi chạy nhánh Paid
  if (useOpenRouter && !useFreeTier && parsedBody && requestedModel) {
    const mappedModel = OPENROUTER_MODEL_MAP[requestedModel];
    if (mappedModel) {
      parsedBody.model = mappedModel;
      requestedModel = mappedModel;
      rawBodyText = JSON.stringify(parsedBody);
    }
  }

  // Nếu đang dùng freeKey (không có paidKey) và model chưa phải :free, ép về openrouter/free
  if (useOpenRouter && useFreeTier && !paidKey && parsedBody && !isFreeModel) {
    parsedBody.model = (
      process.env.OPENROUTER_FREE_MODEL || DEFAULT_OPENROUTER_FREE_MODEL
    ).trim();
    rawBodyText = JSON.stringify(parsedBody);
  }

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
  console.log(
    "[Provider Tier]",
    useOpenRouter ? (useFreeTier ? "openrouter-free" : "openrouter-paid") : "legacy",
  );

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

  // #1815 try to refuse gpt4 request (bỏ qua khi đang ép fallback openrouter/free)
  if (
    serverConfig.customModels &&
    rawBodyText &&
    !(useOpenRouter && useFreeTier && !paidKey)
  ) {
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
