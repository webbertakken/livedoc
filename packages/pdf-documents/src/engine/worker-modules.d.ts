// What wrangler hands a Worker for a `.wasm` import: a compiled WebAssembly.Module.
declare module '*.wasm' {
  const mod: WebAssembly.Module;
  export default mod;
}
