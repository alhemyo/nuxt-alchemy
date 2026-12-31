import { ref } from 'vue'

/** `check` is only there while someone develops the site. */

export type Panel = 'find' | 'todo' | 'check' | 'publish' | 'settings'

export type SettingsScope = 'page' | 'site' | 'assistants'

/** One of the parts that `PanelSwitch` chooses between. */

export interface SwitchItem<T extends string = string> {
  name:    string
  value:   T
  /** Says more than a short name, such as the language behind "EN". */
  title?:  string
  /** Shows a dot. The title says what it means. */
  isOpen?: boolean
}

/** Whether the bar is out. */

export const isBarOpen      = ref( false )

/** The panel that is open beside it. */

export const openPanel      = ref<Panel>()

export const settingsScope  = ref<SettingsScope>( 'page' )

/** Language of the site's settings to start with. Without one, it is that of the page. */

export const settingsLocale = ref<string>()

export function showPanel( name: Panel ) {

  isBarOpen.value = true
  openPanel.value = name

}

export function showSettings( scope: SettingsScope = 'page', locale?: string ) {

  settingsScope.value  = scope
  settingsLocale.value = locale

  showPanel( 'settings' )

}

export function closeBar() {

  isBarOpen.value = false
  openPanel.value = undefined

}
