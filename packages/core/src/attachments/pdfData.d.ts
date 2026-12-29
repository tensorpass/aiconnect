// The files of pdf.js the build writes as modules (pdfData.mjs): each file's bytes in base64, by its name.
declare module '*/pdfData/decoders.js' {
  const files: Record<string, string>;
  export default files;
}

declare module '*/pdfData/characterMaps.js' {
  const files: Record<string, string>;
  export default files;
}
