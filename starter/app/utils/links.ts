/**
 * Keeps visitors in their language when a link leads to a page of this site. Other websites and files stay as they are.
 *
 * @param toLocalePath What `useLocalePath` returns
 */

export function getLink( link: string | undefined, toLocalePath: ( path: string ) => string ) {

  const isPage = link?.startsWith( '/' ) && !/\.\w+$/.test( link )

  return isPage ? toLocalePath( link! ) : link

}
