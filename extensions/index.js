/**
 * Host dispatcher for the Alibaba Token Plan provider.
 *
 * Pi and OMP resolve extension host modules differently: Pi maps
 * `@earendil-works/pi-ai` (createProvider), while OMP maps the same specifier
 * to its own bundle that has no `createProvider` and uses
 * `registerProvider(id, config)`. The static import graph therefore has to
 * differ per host, so each implementation lives in its own module and is
 * imported only for the host that runs it.
 *
 * Host markers: OMP exposes `pi.pi`, `pi.zod` and `pi.arktype`; Pi exposes
 * none of them.
 *
 * The static host import below is load-bearing, not unused. Pi's loader lets
 * jiti try a native import first and only maps host specifiers for modules it
 * had to transform; a native import of this file would succeed (its only other
 * import is relative), and the dynamic imports below would then resolve
 * natively and fail on `@earendil-works/pi-ai`. Importing the host specifier
 * here makes the native attempt fail, so jiti transforms this module and the
 * host modules it imports dynamically get the mapped specifiers. OMP resolves
 * the specifier itself; the namespace is never read there.
 */
import * as hostAi from "@earendil-works/pi-ai";
import { REFRESH_INTERVAL_MS } from "../src/models.js";

const PROVIDER_ID = "alibaba-openai";

function isOmpHost(pi) {
	return Boolean(pi && (pi.pi !== undefined || pi.zod !== undefined || pi.arktype !== undefined));
}

export default async function register(pi, options) {
	if (isOmpHost(pi)) {
		const { default: registerOmp } = await import("./host-omp.js");
		return registerOmp(pi, options);
	}
	const { default: registerPi } = await import("./host-pi.js");
	return registerPi(pi, options);
}

export { PROVIDER_ID, REFRESH_INTERVAL_MS };