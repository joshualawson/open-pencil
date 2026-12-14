<script setup lang="ts">
import type { Component } from 'vue'
import IconApple from '~icons/ai/apple'
import IconGithub from '~icons/ai/github'
import IconGoogle from '~icons/ai/google'
import IconShieldCheck from '~icons/lucide/shield-check'

import type { CloudSocialProvider } from '@open-pencil/cloud/contract'

/** A sign-in provider's mark, drawn in `currentColor`: the one place a new provider's logo goes. */
const { provider } = defineProps<{ provider: CloudSocialProvider }>()

const LOGOS: Record<CloudSocialProvider, Component> = {
  google: IconGoogle,
  apple: IconApple,
  github: IconGithub,
  // The deployment's own identity provider has no brand mark of its own.
  oidc: IconShieldCheck
}
</script>

<template>
  <component :is="LOGOS[provider]" />
</template>
