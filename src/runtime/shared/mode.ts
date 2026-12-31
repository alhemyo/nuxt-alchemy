import { ref } from 'vue'

// Part of every page, so it stays this small. Module-level state is shared between requests on the
// server, so only the editor may change it, in the browser.

export const isEditMode = ref( false )
