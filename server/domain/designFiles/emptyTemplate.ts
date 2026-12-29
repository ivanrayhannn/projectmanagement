import { withDocumentName } from './figcraftZip'

// The .figcraft a new, empty design file starts from (POST /api/studio/files): one empty page.
// Made with the FigCraft engine itself (figcraft-cli 0.10.0, `mcp`, save_file on a fresh document),
// so the editor opens it like any file it saved. To make it again:
//   connect a figcraft-cli mcp session, call save_file { path: "empty.figcraft" }, then base64 it.

const EMPTY_FIGCRAFT_BASE64 =
  'UEsDBBQAAAAIAAAAIQCaOUHcEgEAAOQBAAANAAAAZG9jdW1lbnQuanNvbnRQS26DMBC9SjVrK4I2gpYbdFN1H0WRMcZYxR5kDAlCuXtnHNooqrqx/Gbex34rtBicjFBBa40Kso0gYNZhtOihygVYJ41+942+QHU4CvDSaWJrN8SFqANtR9rkvMKG7yvkfNgm6Tf+J/GechLEZWDMOkK1VF8m4OSJvEKAKtu9FVn5un8RYB5Q/YAkee+yq4C2xzPnU/wQMOLNfoVGz1Zx0Af6f4LyvCz2ZVZsSXeYou7wN4v8ZUy9wIAhBmkj0NhMNv2b33C2TexYngnotDUdNUvgSjSvL/HEpTwLGOPS/0hmGaysE1xBYd9rxSF/t4cjuagpBO3jKfXH/TaoJscTkmLYVAodz26ibwAAAP//AwBQSwECFAMUAAAACAAAACEAmjlB3BIBAADkAQAADQAAAAAAAAAAAAAApIEAAAAAZG9jdW1lbnQuanNvblBLBQYAAAAAAQABADsAAAA9AQAAAAA='

/**
 * A fresh copy of the empty .figcraft (zip with document.json, no thumbnail). With a name, the
 * document is named after it (document.json "name", shown on the FigCraft tab) instead of "empty".
 */
export function emptyFigcraft(name?: string) {
  const bytes = Buffer.from(EMPTY_FIGCRAFT_BASE64, 'base64')
  return name ? (withDocumentName(bytes, name) ?? bytes) : bytes
}
