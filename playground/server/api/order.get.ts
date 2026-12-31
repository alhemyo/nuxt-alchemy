/** Counts with what is published, also for an editor who is still trying out another price. */

export default defineEventHandler( async event => {

  const { seats, coursePrice } = await getAlchemySettings( event, 'site' )

  return { count: seats, total: seats * coursePrice }

})
