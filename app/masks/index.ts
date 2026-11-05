import { Mask } from "../store/mask";
import { type BuiltinMask } from "./typing";
export { type BuiltinMask } from "./typing";

import { VI_MASKS } from "./vi";

export const BUILTIN_MASK_ID = 100000;

export const BUILTIN_MASK_STORE = {
  buildinId: BUILTIN_MASK_ID,
  masks: {} as Record<string, BuiltinMask>,
  get(id?: string) {
    if (!id) return undefined;
    return this.masks[id] as Mask | undefined;
  },
  add(m: BuiltinMask) {
    const mask = { ...m, id: this.buildinId++, builtin: true };
    this.masks[mask.id] = mask;
    return mask;
  },
};

export const BUILTIN_MASKS: BuiltinMask[] = [];

// Chỉ nạp độc quyền danh sách Chuyên gia AI tiếng Việt của SinhHAI, loại bỏ hoàn toàn rác mặc định
VI_MASKS.forEach((m) => {
  BUILTIN_MASKS.push(BUILTIN_MASK_STORE.add(m));
});
