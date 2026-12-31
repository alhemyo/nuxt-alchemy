<template>

  <!-- Under the words that were written for the picture before this one -->

  <p class="alchemy-old-words" role="status"><span>This was about the old picture. Does it still fit?</span></p>

</template>

<style scoped>

/* A line of its own, which doesn't make the bar around it wider. The class wins over what the bar says about a `p`. */

p.alchemy-old-words {
  flex: none;
  width: 0;
  min-width: 100%;
  max-width: none;
  margin: 0;
  padding: 0;
}

span {
  display: block;
  padding: 4px 12px 8px;
  color: var(--al-ink);
  font: 400 12px/16px system-ui, sans-serif;
}

</style>
