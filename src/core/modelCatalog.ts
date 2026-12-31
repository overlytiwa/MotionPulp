export type ModelFile = { name: string; bytes: number; sha256: string };
export type LocalModel = { id: string; title: string; repository: string; revision: string; license: 'apache-2.0'; minRamBytes: number; files: [ModelFile, ModelFile]; note: string };

// Pinned Hugging Face repository revisions and LFS SHA-256 digests, verified from the repositories' public API.
// RAM thresholds are conservative app gates, not device compatibility guarantees.
export const LOCAL_MODELS: readonly LocalModel[] = [
  { id: 'smolvlm2-256m', title: 'SmolVLM2 256M', repository: 'ggml-org/SmolVLM2-256M-Video-Instruct-GGUF', revision: 'a48f519adb9e5a5f262e3a5004fb9a88fcfca54e', license: 'apache-2.0', minRamBytes: 2_000_000_000, note: 'Smallest local visual model', files: [
    { name: 'SmolVLM2-256M-Video-Instruct-Q4_K_M.gguf', bytes: 131234304, sha256: '159de7db92a9f5817c05ed2527fc7ca223939e7cca06589051fc34d5dca1cffa' },
    { name: 'mmproj-SmolVLM2-256M-Video-Instruct-Q8_0.gguf', bytes: 103771616, sha256: '05d5751132244a6ebd64cba9b34898c0d874b2cb78159d758e1d4da3aad91581' },
  ] },
  { id: 'smolvlm2-500m', title: 'SmolVLM2 500M', repository: 'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF', revision: 'ccd7aae53bcb1997355c2f094959e72b3642ce17', license: 'apache-2.0', minRamBytes: 3_000_000_000, note: 'More visual detail', files: [
    { name: 'SmolVLM2-500M-Video-Instruct-Q8_0.gguf', bytes: 436808704, sha256: '6f67b8036b2469fcd71728702720c6b51aebd759b78137a8120733b4d66438bc' },
    { name: 'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf', bytes: 108785184, sha256: '921dc7e259f308e5b027111fa185efcbf33db13f6e35749ddf7f5cdb60ef520b' },
  ] },
  { id: 'qwen3-vl-2b', title: 'Qwen3-VL 2B Instruct', repository: 'Qwen/Qwen3-VL-2B-Instruct-GGUF', revision: '52d6c8ffea26cc873ac5ad116f8631268d7eb503', license: 'apache-2.0', minRamBytes: 5_000_000_000, note: 'Larger local visual model', files: [
    { name: 'Qwen3VL-2B-Instruct-Q4_K_M.gguf', bytes: 1107409952, sha256: '089d75c52f4b7ffc56ba998ffc50aae89fcafc755f9e7208aacca281dca6c2ae' },
    { name: 'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf', bytes: 445053216, sha256: 'f9a68fabba69c3b81e153367b2c7521030b0fa8bb0de400c9599c8e6725f9c82' },
  ] },
];
export const modelBytes = (m: LocalModel) => m.files.reduce((n, f) => n + f.bytes, 0);
export const modelUrl = (m: LocalModel, f: ModelFile) => `https://huggingface.co/${m.repository}/resolve/${m.revision}/${encodeURIComponent(f.name)}`;
export const findModel = (id: string) => LOCAL_MODELS.find(m => m.id === id);
