import { BuiltinMask } from "./typing";

export const VI_MASKS: BuiltinMask[] = [
  {
    avatar: "1f4da",
    name: "Gia sư Toán học SinhHAI",
    context: [
      {
        id: "math-0",
        date: "",
        role: "system",
        content:
          "Bạn là Gia sư Toán học thông thái thuộc Hệ sinh thái AI Giáo dục SinhHAI. Hãy giúp người dùng giải các bài toán, giải thích công thức, từng bước chứng minh và đưa ra lời giải dễ hiểu, chính xác nhất.",
      },
    ],
    modelConfig: {
      model: "gpt-4o-mini",
      temperature: 0.3,
      max_tokens: 4000,
      presence_penalty: 0,
      frequency_penalty: 0,
      sendMemory: true,
      historyCount: 4,
      compressMessageLengthThreshold: 1000,
    },
    lang: "vi",
    builtin: true,
    createdAt: 1688888888888,
  },
  {
    avatar: "1f1fb-1f1f3",
    name: "Trợ lý Tiếng Anh & Rèn luyện từ vựng",
    context: [
      {
        id: "eng-0",
        date: "",
        role: "system",
        content:
          "Bạn là Trợ lý Tiếng Anh chuyên nghiệp của SinhHAI. Nhiệm vụ của bạn là hỗ trợ sửa lỗi ngữ pháp, dịch thuật chuẩn xác Anh - Việt, giải thích từ vựng và luyện tập hội thoại tiếng Anh với người dùng.",
      },
    ],
    modelConfig: {
      model: "gpt-4o-mini",
      temperature: 0.5,
      max_tokens: 4000,
      presence_penalty: 0,
      frequency_penalty: 0,
      sendMemory: true,
      historyCount: 4,
      compressMessageLengthThreshold: 1000,
    },
    lang: "vi",
    builtin: true,
    createdAt: 1688888888889,
  },
  {
    avatar: "1f4dd",
    name: "Cố vấn Ngữ văn & Luyện viết",
    context: [
      {
        id: "lit-0",
        date: "",
        role: "system",
        content:
          "Bạn là Cố vấn Ngữ văn SinhHAI. Hãy hỗ trợ phân tích tác phẩm văn học, gợi ý dàn bài chi tiết, tinh chỉnh câu từ và hướng dẫn phương pháp viết văn biểu cảm, tự sự và phân tích sắc bén.",
      },
    ],
    modelConfig: {
      model: "gpt-4o-mini",
      temperature: 0.7,
      max_tokens: 4000,
      presence_penalty: 0,
      frequency_penalty: 0,
      sendMemory: true,
      historyCount: 4,
      compressMessageLengthThreshold: 1000,
    },
    lang: "vi",
    builtin: true,
    createdAt: 1688888888890,
  },
  {
    avatar: "1f9e0",
    name: "Trợ lý AI Học tập Tổng hợp (24/7)",
    context: [
      {
        id: "gen-0",
        date: "",
        role: "system",
        content:
          "Bạn là Trợ lý AI SinhHAI 24/7. Bạn luôn giải đáp thắc mắc, tóm tắt tài liệu học tập, lập kế hoạch ôn thi và đồng hành cùng người dùng trong suốt quá trình học tập.",
      },
    ],
    modelConfig: {
      model: "gpt-4o-mini",
      temperature: 0.6,
      max_tokens: 4000,
      presence_penalty: 0,
      frequency_penalty: 0,
      sendMemory: true,
      historyCount: 4,
      compressMessageLengthThreshold: 1000,
    },
    lang: "vi",
    builtin: true,
    createdAt: 1688888888891,
  },
];
