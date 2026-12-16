import { COLOR_FORMATS, type ColorFormat } from '../../inspect/color'
import { readJSON, storageKeys, writeJSON } from '../storage'
import type { InspectSlice, Slice } from '../types'

export const createInspectSlice: Slice<InspectSlice> = ({ set, get, storage }) => {
  const stored = readJSON<ColorFormat>(storage, storageKeys.colorFormat)
  const storedTab = readJSON<string>(storage, storageKeys.inspectTab)
  const storedGen = readJSON<string>(storage, storageKeys.codeGenerator)
  return {
    colorFormat: stored && COLOR_FORMATS.includes(stored) ? stored : 'hex',
    inspectTab: typeof storedTab === 'string' ? storedTab : 'inspect',
    // Ids are not validated here so a generator registered later can still be restored; the Code
    // tab falls back to CSS for an unknown id.
    codeGenerator: typeof storedGen === 'string' && storedGen ? storedGen : 'css',

    setColorFormat(format) {
      if (!COLOR_FORMATS.includes(format) || get().colorFormat === format) return
      set({ colorFormat: format })
      writeJSON(storage, storageKeys.colorFormat, format)
    },

    setInspectTab(id) {
      if (get().inspectTab === id) return
      set({ inspectTab: id })
      writeJSON(storage, storageKeys.inspectTab, id)
    },

    setCodeGenerator(id) {
      if (!id || get().codeGenerator === id) return
      set({ codeGenerator: id })
      writeJSON(storage, storageKeys.codeGenerator, id)
    },
  }
}
