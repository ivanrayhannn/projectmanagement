/** 200 with a file to download, never cached: it reflects the data at the moment of the request. */
export function download(bytes: Uint8Array, fileName: string, type: string) {
  return new Response(bytes as BodyInit, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${fileName.replace(/[^\w.-]/g, '_')}"`,
      'Cache-Control': 'no-store',
    },
  })
}
