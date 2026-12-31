import { startLogin } from '../../utils/login'
import { getGitHubUrl } from '../../utils/github-login'
import { defineEventHandler } from 'h3'

/** Sends someone to GitHub to sign in. */

export default defineEventHandler( event => startLogin( event, 'github', getGitHubUrl ))
