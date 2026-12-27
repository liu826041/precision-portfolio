<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowDown, ArrowUpRight, Braces, GitFork, GraduationCap, Layers3, Moon, Sun } from '@lucide/vue'
import { profile, projects } from './content/profile'
import Calculator from './features/calculator/Calculator.vue'

const preference = matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(preference.matches)
const syncPreference = (event: MediaQueryListEvent) => { systemDark.value = event.matches }
preference.addEventListener('change', syncPreference)
onBeforeUnmount(() => preference.removeEventListener('change', syncPreference))

function savedTheme() {
  try {
    const saved = localStorage.getItem('precision-portfolio-theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch { /* The current session can still change themes. */ }
  return null
}
const override = ref(savedTheme())
const repository = 'https://github.com/liu826041/precision-portfolio'
const javaEvidence = import.meta.env.BASE_URL + 'evidence/java-calculation.png'
const dark = computed(() => override.value ? override.value === 'dark' : systemDark.value)
watch(dark, enabled => {
  document.documentElement.dataset.theme = enabled ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', enabled ? '#101425' : '#f6f7fb')
}, { immediate: true })

function toggleTheme() {
  override.value = dark.value ? 'light' : 'dark'
  try { localStorage.setItem('precision-portfolio-theme', override.value) }
  catch { /* The current session keeps the chosen theme. */ }
}
</script>

<template>
  <a class="skip-link" href="#main">跳到正文</a>
  <header class="site-header">
    <div class="container nav-inner">
      <a href="#" class="brand">
        <span class="brand-icon"><Braces :size="20" aria-hidden="true" /></span>
        {{ profile.displayName }}
      </a>
      <nav aria-label="页面导航">
        <a href="#projects">项目</a>
        <a href="#about">关于</a>
        <button type="button" class="theme-button" :aria-label="dark ? '切换到浅色模式' : '切换到深色模式'" @click="toggleTheme">
          <Sun v-if="dark" :size="17" aria-hidden="true" />
          <Moon v-else :size="17" aria-hidden="true" />
        </button>
        <a :href="profile.github" target="_blank" rel="noreferrer" class="nav-github">
          <GitFork :size="17" aria-hidden="true" /> <span>GitHub</span>
        </a>
      </nav>
    </div>
  </header>

  <main id="main" class="container">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="education"><GraduationCap :size="18" aria-hidden="true" /> {{ profile.education }}</p>
        <h1 id="hero-title">个人作品集</h1>
        <p class="hero-intro">我关注 Java 后端、接口契约与边界条件。试试表达式工作台，看看一道算式如何变成可以逐步核对的结果。</p>
        <div class="hero-actions">
          <a class="primary-link" href="#calculator">试试计算器 <ArrowDown :size="17" aria-hidden="true" /></a>
          <a class="plain-link" href="#projects">浏览项目 <ArrowUpRight :size="17" aria-hidden="true" /></a>
        </div>
        <div class="precision-card">
          <div>
            <strong>34<span> 位</span></strong>
            <p>有效数字，逐步舍入</p>
          </div>
          <div>
            <strong>2<span> 套</span></strong>
            <p>独立计算引擎</p>
          </div>
        </div>
      </div>
      <Calculator />
    </section>

    <section id="projects" class="project-section" aria-labelledby="projects-title">
      <div class="section-title">
        <h2 id="projects-title">项目经历</h2>
        <Layers3 :size="22" aria-hidden="true" />
      </div>
      <div class="projects">
        <article class="project calculator-project">
          <div class="project-meta"><span>Java · TypeScript</span></div>
          <h3>精度实验室</h3>
          <p>用独立的 Java 和 TypeScript 解析器求值，对照结果、操作数和每一步计算。Java 不可用时，浏览器接管计算。</p>
          <div class="project-links">
            <a :href="repository">源代码 <ArrowUpRight :size="16" aria-hidden="true" /></a>
            <a :href="repository + '/blob/main/docs/architecture.md'">架构与测试 <ArrowUpRight :size="16" aria-hidden="true" /></a>
            <a :href="repository + '/blob/main/src/main/resources/static/api/openapi.yaml'">OpenAPI <ArrowUpRight :size="16" aria-hidden="true" /></a>
          </div>
          <details class="project-evidence">
            <summary>查看本地 Java 实测截图</summary>
            <img :src="javaEvidence" width="552" height="882" loading="lazy"
              alt="本地 Spring Boot 返回计算结果 3，页面显示与浏览器核对一致、服务端求值耗时和请求编号。">
          </details>
        </article>
        <article v-for="project in projects" :key="project.name" class="project">
          <div class="project-meta"><span>{{ project.field }}</span><span>{{ project.status }}</span></div>
          <h3>{{ project.name }}</h3>
          <p>{{ project.summary }}</p>
          <p class="question">{{ project.question }}</p>
          <a v-if="project.url" :href="project.url" target="_blank" rel="noreferrer">
            查看仓库 <ArrowUpRight :size="16" aria-hidden="true" />
          </a>
        </article>
      </div>
    </section>

    <section id="about" class="about-section" aria-labelledby="about-title">
      <h2 id="about-title">关于我</h2>
      <p>本科软件工程方向。我关注业务状态、接口契约和边界条件，也希望把工程细节做成别人可以亲手验证的体验。</p>
      <a v-if="profile.resumeUrl" :href="profile.resumeUrl">下载简历</a>
      <a v-if="profile.email" :href="'mailto:' + profile.email">邮件联系</a>
      <a :href="profile.github" target="_blank" rel="noreferrer">GitHub 主页 <ArrowUpRight :size="16" aria-hidden="true" /></a>
    </section>
  </main>
  <footer class="container site-footer"><span>{{ profile.displayName }}</span><span>软件工程作品集</span></footer>
</template>
