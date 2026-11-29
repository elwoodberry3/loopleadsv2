export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertSafeRuntimeConfig } = await import("./server/startup-checks");
    assertSafeRuntimeConfig();
  }
}
