// モック（AI 作成）。応募版 app/ にコピーしないこと
import './style.css'
import exifr from 'exifr'

type Card = { img: string; date?: string; place?: string; memo: string; guess: string; pinnedAt: number }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const KEY = 'pindome-board'
// ponytail: localStorage は約5MB上限。枚数が増えたら IndexedDB に
const load = (): Card[] => JSON.parse(localStorage.getItem(KEY) ?? '[]')
let current: Omit<Card, 'memo' | 'guess' | 'pinnedAt'> | null = null
let guessText = ''

// 写真を縮めて保存容量を抑える
async function shrink(file: File, max = 600): Promise<string> {
  const bmp = await createImageBitmap(file)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = bmp.width * s; c.height = bmp.height * s
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

$<HTMLInputElement>('file').onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const [img, tags] = await Promise.all([shrink(file), exifr.parse(file, { gps: true }).catch(() => null)])
  const d: Date | undefined = tags?.DateTimeOriginal ?? tags?.CreateDate
  current = {
    img,
    date: d?.toLocaleDateString('ja-JP'),
    place: tags?.latitude != null ? `${tags.latitude.toFixed(3)}, ${tags.longitude.toFixed(3)}` : undefined,
  }
  $<HTMLImageElement>('photo').src = img
  // ランダムな小窓だけ見せて、残りを隠す
  const x = 15 + Math.random() * 50, y = 15 + Math.random() * 50
  $('cover').style.clipPath = `polygon(0 0,100% 0,100% 100%,0 100%,0 ${y}%,${x}% ${y}%,${x}% ${y + 20}%,${x + 20}% ${y + 20}%,${x + 20}% ${y}%,0 ${y}%)`
  $('pick').hidden = true
  $('quiz').classList.remove('hidden')
}

$<HTMLFormElement>('guess').onsubmit = (e) => {
  e.preventDefault()
  const f = new FormData(e.target as HTMLFormElement)
  guessText = [f.get('where'), f.get('when'), f.get('what')].filter(Boolean).join(' / ')
  $('cover').style.clipPath = 'inset(100% 0 0 0)'
  $('result').textContent = `答え：${current?.date ?? '撮影日不明'}　${current?.place ? `位置 ${current.place}` : '位置不明'}`
  $('answer').classList.remove('hidden')
}

$('pin').onclick = () => {
  if (!current) return
  const board = [{ ...current, memo: $<HTMLTextAreaElement>('memo').value, guess: guessText, pinnedAt: Date.now() }, ...load()]
  localStorage.setItem(KEY, JSON.stringify(board))
  location.reload()
}

function render() {
  $('board').replaceChildren(...load().map((c, i) => {
    const li = document.createElement('li')
    li.className = 'relative bg-white p-2 pb-3 shadow-md'
    li.style.rotate = `${(i % 3 - 1) * 2}deg`
    li.innerHTML = '<span class="absolute -top-2 left-1/2 -translate-x-1/2 size-4 rounded-full bg-red-600 shadow"></span><img class="w-full" alt=""><p class="mt-2 text-sm text-stone-600"></p><p class="text-base"></p>'
    li.querySelector('img')!.src = c.img
    const [meta, memo] = li.querySelectorAll('p')
    meta.textContent = c.date ?? '日付不明'
    memo.textContent = c.memo
    return li
  }))
}
render()
