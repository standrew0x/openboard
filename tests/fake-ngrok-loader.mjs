// Test-process-only loader. Production always imports the real official SDK.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@ngrok/ngrok') return { url: new URL('./fake-ngrok.mjs', import.meta.url).href, shortCircuit: true };
  return nextResolve(specifier, context);
}
