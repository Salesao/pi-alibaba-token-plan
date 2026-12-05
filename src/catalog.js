// Model metadata. The plan's own /models answer carries ids only, so limits and
// thinking settings come from the pi.dev catalogs of the Qwen Token Plan
// providers, then from a small verified table for models those catalogs lag on.
// Catalog entries describe a different domain: their baseUrl is never used.

export const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

// Verified differences of this endpoint; catalogs add thinking format per model.
export const BASE_COMPAT = {
	supportsDeveloperRole: false,
	supportsStore: false,
	maxTokensField: "max_completion_tokens",
};

// Personal catalogs first: the Team catalog is a superset that covers lags.
export const CATALOG_URLS = [
	"https://pi.dev/api/models/providers/qwen-token-plan-individual?types=chat",
	"https://pi.dev/api/models/providers/qwen-token-plan?types=chat",
	"https://pi.dev/api/models/providers/qwen-token-plan-individual-cn?types=chat",
	"https://pi.dev/api/models/providers/qwen-token-plan-cn?types=chat",
];

const REQUEST_TIMEOUT_MS = 6000;

// /models also lists image, video, audio and decision models, which cannot be used for chat.
const CHAT_FAMILY_ID = /^(qwen|glm|deepseek|kimi|minimax)/i;
// `decision` is the system-one model: it answers on /compatible-mode/v1/systemone with typed
// questions and no generated text, so an OpenAI chat request cannot drive it.
const NON_CHAT_ID = /(^wan|image|audio|tts|asr|realtime|video|embed|rerank|ocr|decision)/i;

// Verified against the Model Studio model pages, which are the authority here: the pi.dev
// catalogs lag them and round their numbers. An entry patches whatever the catalogs (or the
// stored snapshot) returned for that id; for a model no catalog describes, the same entry is
// built from the defaults in applyVerified. Specs come from
// https://docs.modelstudio.console.alibabacloud.com/en/model-studio/<model-id>.
export const VERIFIED_OVERRIDES = {
	// Alias: qwen4.0-max. Thinking on by default (high).
	"qwen4-max": {
		name: "Qwen4 Max",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 1_000_000,
		// Docs: max output is 262,144 in thinking mode but only 131,072 in non-thinking mode.
		maxTokens: 262_144,
		// Docs: reasoning_effort accepts low|high|xhigh only, and pi sends one fixed output
		// budget, so `off` would ask for 262,144 tokens on a mode capped at 131,072.
		thinkingLevelMap: { off: null, minimal: null, low: "low", medium: null, high: "high", xhigh: "xhigh", max: null },
		compat: { thinkingFormat: "qwen", supportsReasoningEffort: true, supportsStrictMode: true },
	},
	// Not in the pi.dev catalogs and not on an Alibaba doc page yet: specs from the Z.ai model
	// page (1M context, 128K output). Thinking always on, effort low|high|max, and it accepts
	// images, unlike the text-only glm-5.2/glm-5.3.
	"glm-5.4": {
		name: "GLM-5.4",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 1_048_576,
		maxTokens: 131_072,
		thinkingLevelMap: { off: null, minimal: null, low: "low", medium: null, high: "high", xhigh: null, max: "max" },
		compat: { thinkingFormat: "qwen", supportsReasoningEffort: true, supportsStrictMode: true },
	},
	// Preview until 2026-11-25. Alias: qwen4.0-max-preview. Thinking on by default (xhigh).
	"qwen4-max-preview": {
		name: "Qwen4 Max Preview",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 1_000_000,
		// Shared budget for thinking and the final answer.
		maxTokens: 393_216,
		thinkingLevelMap: { off: null, minimal: null, low: "low", medium: "medium", high: null, xhigh: "xhigh", max: null },
		compat: { thinkingFormat: "qwen", supportsReasoningEffort: true, supportsStrictMode: true },
	},

	// Documented values the pi.dev catalogs round down or have not caught up with yet.
	// Only the fields that differ are listed; everything else keeps coming from the catalog.
	"qwen3.7-plus": { maxTokens: 131_072 },
	"glm-5.2": { contextWindow: 1_048_576 },
	"glm-5.3": { contextWindow: 1_048_576 },
	"deepseek-v4.1-flash": { maxTokens: 393_216 },
	"deepseek-v4.1-flash-1017": { maxTokens: 393_216 },
	"deepseek-v4-pro": { maxTokens: 393_216 },
	"deepseek-v4-pro-0813": { maxTokens: 393_216 },
};

// What a model the catalogs do not describe at all starts from before its entry is applied.
const OVERRIDE_BASE = { reasoning: false, input: ["text"], contextWindow: 131_072, maxTokens: 16_384 };

export function isChatCandidate(id) {
	return id === "auto" || (CHAT_FAMILY_ID.test(id) && !NON_CHAT_ID.test(id));
}

export function toModelConfig(raw) {
	if (!raw || typeof raw.id !== "string" || typeof raw.contextWindow !== "number" || typeof raw.maxTokens !== "number") {
		return undefined;
	}
	const input = Array.isArray(raw.input) ? raw.input.filter((kind) => kind === "text" || kind === "image") : ["text"];
	const model = {
		id: raw.id,
		name: typeof raw.name === "string" ? raw.name : raw.id,
		reasoning: raw.reasoning === true,
		input: input.length > 0 ? input : ["text"],
		cost: ZERO_COST, // subscription credits, not per-token prices
		contextWindow: raw.contextWindow,
		maxTokens: raw.maxTokens,
		compat: { ...BASE_COMPAT, ...raw.compat },
	};
	if (raw.thinkingLevelMap) model.thinkingLevelMap = raw.thinkingLevelMap;
	if (raw.inputLimits) model.inputLimits = raw.inputLimits;
	return model;
}

/**
 * Doc-verified values win over a catalog or snapshot entry. With no entry to patch they are
 * built from OVERRIDE_BASE instead, so a model the catalogs have never seen still gets its
 * real limits rather than the unverified fallback.
 */
function applyVerified(id, base) {
	const patch = VERIFIED_OVERRIDES[id];
	if (!patch) return base;
	// An entry without a name only corrects fields of a known model. With nothing to correct it
	// stays unknown and takes the conservative fallback, rather than being invented from defaults.
	if (!base && patch.name === undefined) return undefined;
	return toModelConfig({
		...OVERRIDE_BASE,
		name: id,
		...(base ?? {}),
		id,
		...patch,
		compat: { ...BASE_COMPAT, ...base?.compat, ...patch.compat },
	});
}

/** Conservative entry for a model that is live but not described anywhere yet. */
export function unverifiedModel(id) {
	return toModelConfig({
		id,
		name: id === "auto" ? "Auto (plan router)" : `${id} (unverified)`,
		reasoning: false,
		input: ["text"],
		contextWindow: 131072,
		maxTokens: 16384,
	});
}

/** Catalog metadata by model id. Never throws: an outage falls back to what we already know. */
export async function fetchCatalogModels({ signal, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS }) {
	const catalogModels = new Map();
	const responses = await Promise.all(
		CATALOG_URLS.map(async (url) => {
			try {
				const response = await fetchImpl(url, {
					headers: { accept: "application/json" },
					signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
				});
				if (!response.ok) return [];
				const body = await response.json();
				return Array.isArray(body) ? body : Array.isArray(body?.models) ? body.models : Object.values(body ?? {});
			} catch {
				return [];
			}
		}),
	);
	for (const entries of responses) {
		for (const raw of entries) {
			if (!raw || (raw.type !== undefined && raw.type !== "chat")) continue;
			const model = toModelConfig(raw);
			if (model && !catalogModels.has(model.id)) catalogModels.set(model.id, model);
		}
	}
	return catalogModels;
}

export function buildModels({ liveIds, catalogModels, previousModels, baseUrl, providerId }) {
	const previousById = new Map((previousModels ?? []).map((model) => [model.id, model]));
	const models = [];
	for (const id of new Set(liveIds)) {
		const known = applyVerified(id, catalogModels.get(id) ?? previousById.get(id));
		const model = known ?? (isChatCandidate(id) ? unverifiedModel(id) : undefined);
		if (!model) continue;
		models.push({
			...toModelConfig(model),
			type: "chat",
			api: "openai-completions",
			provider: providerId,
			baseUrl,
		});
	}
	return models.sort((left, right) => left.id.localeCompare(right.id));
}
const OMP_THINKING_EFFORTS = ["minimal", "low", "medium", "high", "xhigh", "max"];

/**
 * Pi stores a level→wire-value map (`thinkingLevelMap`). OMP's ProviderConfig
 * takes a capability object instead: the supported efforts plus the same wire
 * remap. Levels mapped to null are unsupported and dropped.
 */
export function toOmpThinking(thinkingLevelMap) {
	if (!thinkingLevelMap) return undefined;
	const efforts = [];
	const effortMap = {};
	for (const level of OMP_THINKING_EFFORTS) {
		const wire = thinkingLevelMap[level];
		if (typeof wire === "string") {
			efforts.push(level);
			effortMap[level] = wire;
		}
	}
	return efforts.length > 0 ? { mode: "effort", efforts, effortMap } : undefined;
}

/** Shape a catalog row for OMP's registerProvider(name, config). */
export function toOmpModelConfig(model) {
	const config = {
		id: model.id,
		name: model.name,
		api: model.api,
		reasoning: model.reasoning,
		input: model.input,
		cost: model.cost,
		contextWindow: model.contextWindow,
		maxTokens: model.maxTokens,
		compat: model.compat,
		baseUrl: model.baseUrl,
	};
	const thinking = toOmpThinking(model.thinkingLevelMap);
	if (thinking) config.thinking = thinking;
	return config;
}
