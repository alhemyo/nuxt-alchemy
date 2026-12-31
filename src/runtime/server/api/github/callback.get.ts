import { finishLogin } from '../../utils/login'
import { getSettings } from '../../utils/settings'
import { getGitHubProfile } from '../../utils/github-login'
import { defineEventHandler } from 'h3'

const API = 'https://api.github.com'

/** Receives the person back from GitHub. */

export default defineEventHandler( event =>
  finishLogin( event, 'github', ( app, code, attempt ) => getGitHubProfile( app, code, attempt, getSettings( event ).github?.apiUrl ?? API )))
