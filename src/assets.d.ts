// Images imported by the renderer are inlined by webpack as data: URLs.
declare module '*.png' {
  const src: string;
  export default src;
}
