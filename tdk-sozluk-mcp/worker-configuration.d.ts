// `wrangler types` bu dosyayı yeniden üretir; şimdilik gerekli en küçük tanımlar.
interface Env {}

interface ExecutionContext {
	waitUntil(promise: Promise<unknown>): void;
	passThroughOnException(): void;
}

interface ExportedHandler<EnvType = unknown> {
	fetch?: (request: Request, env: EnvType, ctx: ExecutionContext) => Response | Promise<Response>;
}
