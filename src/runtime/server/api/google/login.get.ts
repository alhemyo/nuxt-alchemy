import { startLogin } from '../../utils/login'
import { getGoogleUrl } from '../../utils/google'
import { defineEventHandler } from 'h3'

/** Sends someone to Google to sign in. */

export default defineEventHandler( event => startLogin( event, 'google', getGoogleUrl ))
