<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { colorFromString, textIconOf, type SiteItem } from '@guiye/shared'
import { useIconCandidates } from '@/composables/useSite'
import { isIdbRef, resolveMediaUrl } from '@/services/storage'
import { isIconFailed, isIconLoaded, markIconFailed, markIconLoaded } from '@/services/iconCache'

/**
 * 渲染网站图标：图片（favicon/远程/上传）、文字、Iconify
 * - 地址同步算出，已加载过的图标直接显示（切换分类不闪）
 * - 未加载完时显示空占位并淡入，不先闪文字
 * - 首选来源失败或超时，换备用来源；全部失败才显示文字
 */
const props = defineProps<{ item: Pick<SiteItem, 'icon' | 'url' | 'title' | 'bgColor'>; size?: number }>()
const candidatesOf = useIconCandidates()
const SLOW_MS = 4000

const candidates = ref<string[]>([])
const index = ref(0)
const src = ref('')
const ready = ref(false)
const allFailed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function pick(from: number) {
  clearTimeout(timer)
  let i = from
  while (i < candidates.value.length && isIconFailed(candidates.value[i]!)) i++
  if (i >= candidates.value.length) {
    allFailed.value = true
    src.value = ''
    return
  }
  index.value = i
  const url = candidates.value[i]!
  ready.value = isIconLoaded(url)
  if (isIdbRef(url)) {
    resolveMediaUrl(url).then((u) => {
      if (candidates.value[index.value] === url) src.value = u
    })
  } else src.value = url
  // 太慢就先试下一个来源（不记为失败，下次仍优先首选）
  if (!ready.value && i + 1 < candidates.value.length) timer = setTimeout(() => !ready.value && pick(i + 1), SLOW_MS)
}

watch(
  () => `${props.item.url}|${JSON.stringify(props.item.icon)}|${candidatesOf(props.item).join('|')}`,
  () => {
    candidates.value = candidatesOf(props.item)
    allFailed.value = false
    pick(0)
  },
  { immediate: true },
)

onBeforeUnmount(() => clearTimeout(timer))

function onLoad() {
  clearTimeout(timer)
  const url = candidates.value[index.value]
  if (url) markIconLoaded(url)
  ready.value = true
}
function onError() {
  const url = candidates.value[index.value]
  // 上传图标（idb）不写失败缓存
  if (url && !isIdbRef(url)) markIconFailed(url)
  pick(index.value + 1)
}

const bg = computed(() => props.item.bgColor || colorFromString(props.item.title || props.item.url))
const isImage = computed(() => props.item.icon.kind === 'favicon' || props.item.icon.kind === 'url')
const showText = computed(() => props.item.icon.kind === 'text' || (isImage.value && (allFailed.value || !candidates.value.length)))
const text = computed(() => (props.item.icon.kind === 'text' && props.item.icon.value ? props.item.icon.value.slice(0, 2) : textIconOf(props.item.title)))
</script>

<template>
  <!-- 文字 / Iconify 图标需要底色；图片图标只显示原图，不加白底、不裁圆角 -->
  <div
    v-if="showText || item.icon.kind === 'iconify'"
    class="relative flex h-full w-full items-center justify-center overflow-hidden shadow-lg"
    :style="{ background: bg, borderRadius: 'var(--icon-radius, 22%)' }"
  >
    <span v-if="showText" class="font-semibold text-white select-none" :style="{ fontSize: `${(size ?? 60) * (text.length > 1 ? 0.34 : 0.42)}px` }">{{ text }}</span>
    <Icon v-else-if="item.icon.kind === 'iconify'" :icon="item.icon.value" class="text-white" :style="{ fontSize: `${(size ?? 60) * 0.58}px` }" />
  </div>
  <div v-else class="gy-img-icon relative flex h-full w-full items-center justify-center">
    <!-- 加载中：极淡的占位，避免空洞 -->
    <div v-if="!ready" class="absolute inset-[12%] animate-pulse bg-white/10" :style="{ borderRadius: 'var(--icon-radius, 22%)' }" />
    <img
      v-if="src"
      :key="src"
      :src="src"
      alt=""
      class="h-full w-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] transition-opacity duration-200"
      :class="ready ? 'opacity-100' : 'opacity-0'"
      decoding="async"
      draggable="false"
      referrerpolicy="no-referrer"
      @load="onLoad"
      @error="onError"
    />
  </div>
</template>
