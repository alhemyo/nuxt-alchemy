import { finishLogin } from '../../utils/login'
import { getGoogleProfile } from '../../utils/google'
import { defineEventHandler } from 'h3'

/** Receives the person back from Google. */

export default defineEventHandler( event => finishLogin( event, 'google', getGoogleProfile ))
