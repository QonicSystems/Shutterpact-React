declare module 'paytmchecksum' {
  const checksum: {
    generateSignature(v: string | Record<string, string>, key: string): Promise<string>
    verifySignature(v: string | Record<string, string>, key: string, signature: string): boolean
  }
  export default checksum
}
