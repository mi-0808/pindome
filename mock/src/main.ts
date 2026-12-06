// モック（AI 作成）。応募版 app/ にコピーしないこと
import './style.css'
import exifr from 'exifr'

type Photo = {
  id: string
  img: string // 縮小した JPEG の dataURL
  date?: number // 撮影日時（ms）
  lat?: number
  lng?: number
  pinned?: { day: string; when: string; whenOk: boolean; where: string; who: string; what: string; memo: string }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

// --- IndexedDB（写真のストック置き場） ---
const dbp = new Promise<IDBDatabase>((ok, ng) => {
  const r = indexedDB.open('pindome', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result)
  r.onerror = () => ng(r.error)
})
const tx = async (mode: IDBTransactionMode) => (await dbp).transaction('photos', mode).objectStore('photos')
const all = async () =>
  new Promise<Photo[]>(async (ok) => { const r = (await tx('readonly')).getAll(); r.onsuccess = () => ok(r.result) })
const put = async (p: Photo) =>
  new Promise<void>(async (ok) => { const s = await tx('readwrite'); s.put(p).onsuccess = () => ok() })

// --- 写真の取り込み ---
async function shrink(file: File, max = 800) {
  const bmp = await createImageBitmap(file)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = bmp.width * s; c.height = bmp.height * s
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

$<HTMLInputElement>('add').onchange = async (e) => {
  const files = [...((e.target as HTMLInputElement).files ?? [])]
  $('stock').textContent = `${files.length}枚を取り込み中…`
  for (const f of files) {
    const [img, t] = await Promise.all([shrink(f), exifr.parse(f, { gps: true }).catch(() => null)])
    const d: Date | undefined = t?.DateTimeOriginal ?? t?.CreateDate
    await put({ id: crypto.randomUUID(), img, date: d?.getTime(), lat: t?.latitude, lng: t?.longitude })
  }
  render()
}

// --- 今日の1枚（同じ日は同じ写真。出題済みは出さない） ---
const today = new Date().toLocaleDateString('sv') // YYYY-MM-DD
async function todaysPhoto(photos: Photo[]) {
  const saved = localStorage.getItem('pindome-today')?.split('|')
  if (saved?.[0] === today) return photos.find((p) => p.id === saved[1])
  const pool = photos.filter((p) => !p.pinned)
  const p = pool[Math.floor(Math.random() * pool.length)]
  if (p) localStorage.setItem('pindome-today', `${today}|${p.id}`)
  return p
}

// --- 「いつ？」の4択：正解＋ほかの写真の日付（足りなければ前後にずらす） ---
const fmt = (ms: number) => new Date(ms).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long' })
function whenChoices(answer: number, photos: Photo[]) {
  const set = new Set([fmt(answer)])
  for (const p of photos.sort(() => Math.random() - 0.5)) if (p.date && set.size < 4) set.add(fmt(p.date))
  for (let k = 1; set.size < 4; k++) set.add(fmt(answer + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 92 * 864e5))
  return [...set].sort(() => Math.random() - 0.5)
}

let current: Photo | undefined

function showQuiz(p: Photo, photos: Photo[]) {
  current = p
  $('quiz').hidden = false
  $<HTMLImageElement>('photo').src = p.img
  // ランダムな小窓だけ見せる
  const x = 10 + Math.random() * 55, y = 10 + Math.random() * 55
  $('cover').style.clipPath = `polygon(0 0,100% 0,100% 100%,0 100%,0 ${y}%,${x}% ${y}%,${x}% ${y + 25}%,${x + 25}% ${y + 25}%,${x + 25}% ${y}%,0 ${y}%)`
  const box = $('whenChoices')
  const opts = p.date ? whenChoices(p.date, photos.filter((q) => q.id !== p.id)) : ['分からない']
  box.innerHTML = ''
  for (const o of opts) {
    const l = document.createElement('label')
    l.className = 'flex items-center gap-2 min-h-11 px-3 rounded border border-stone-400 bg-white has-checked:border-stone-900 has-checked:border-2'
    l.innerHTML = '<input type="radio" name="when" required><span></span>'
    l.querySelector('input')!.value = o
    l.querySelector('span')!.textContent = o
    box.append(l)
  }
}

$<HTMLFormElement>('guess').onsubmit = (e) => {
  e.preventDefault()
  if (!current) return
  const f = new FormData(e.target as HTMLFormElement)
  const when = String(f.get('when'))
  const correct = current.date ? fmt(current.date) : undefined
  const whenOk = !!correct && when === correct
  current.pinned = { day: today, when, whenOk, where: String(f.get('where')), who: String(f.get('who')), what: String(f.get('what')), memo: '' }
  $('cover').style.clipPath = 'inset(100% 0 0 0)'

  // 正解：写真データから分かるのは「いつ」と「どこ」だけ
  const row = (k: string, v: string | Node) => {
    const dt = document.createElement('dt'); dt.className = 'font-bold'; dt.textContent = k
    const dd = document.createElement('dd'); dd.append(v)
    return [dt, dd]
  }
  const map = document.createElement('a')
  if (current.lat != null && current.lng != null) {
    map.href = `https://maps.apple.com/?ll=${current.lat},${current.lng}&q=${encodeURIComponent('ここで撮影')}`
    map.target = '_blank'; map.className = 'underline'; map.textContent = '撮った場所を地図で見る'
  }
  $('result').replaceChildren(
    ...row('いつ', correct ? `${whenOk ? '○ 正解' : '× 不正解'}（${new Date(current.date!).toLocaleDateString('ja-JP')}）` : '撮影日のデータなし'),
    ...row('どこで', map.href ? map : '位置のデータなし'),
    ...row('誰と', '写真からは分からない。自分の答えを残します'),
    ...row('何を', '同上'),
  )
  $('guess').hidden = true
  $('answer').hidden = false
}

$('pin').onclick = async () => {
  if (!current?.pinned) return
  current.pinned.memo = $<HTMLTextAreaElement>('memo').value
  await put(current)
  location.reload()
}

// --- 画面 ---
async function render() {
  const photos = await all()
  const left = photos.filter((p) => !p.pinned).length
  $('stock').textContent = photos.length ? `ストック ${left}枚 / ピンどめ ${photos.length - left}枚` : ''
  $('empty').hidden = photos.length > 0
  const p = photos.length ? await todaysPhoto(photos) : undefined
  $('done').hidden = !(p?.pinned?.day === today)
  if (p && !p.pinned) showQuiz(p, photos)

  const pinned = photos.filter((q) => q.pinned).sort((a, b) => b.pinned!.day.localeCompare(a.pinned!.day))
  $('board').replaceChildren(...pinned.map((q, i) => {
    const li = document.createElement('li')
    li.className = 'relative bg-white p-2 pb-3 shadow-md'
    li.style.rotate = `${((i % 3) - 1) * 2}deg`
    li.innerHTML = '<span class="absolute -top-2 left-1/2 -translate-x-1/2 size-4 rounded-full bg-red-600 shadow"></span><button class="block w-full" aria-label="写真アプリで探す手がかりを見る"><img class="w-full" alt=""></button><p class="mt-2 text-sm text-stone-600"></p><p class="text-sm"></p><p class="text-base"></p>'
    li.querySelector('img')!.src = q.img
    li.querySelector('button')!.onclick = () => showHint(q)
    const [meta, quiz, memo] = li.querySelectorAll('p')
    meta.textContent = `${q.date ? new Date(q.date).toLocaleDateString('ja-JP') : '日付不明'}　いつ${q.pinned!.whenOk ? '○' : '×'}`
    quiz.textContent = [q.pinned!.where, q.pinned!.who, q.pinned!.what].filter(Boolean).join(' / ')
    memo.textContent = q.pinned!.memo
    return li
  }))
}

// --- 写真アプリで探す手がかり（Web からは写真アプリの特定の写真を開けないため） ---
function showHint(q: Photo) {
  const word = q.date ? new Date(q.date).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }) : ''
  $<HTMLImageElement>('hintImg').src = q.img
  $('hintWord').textContent = word || '撮影日のデータがありません'
  $('hintTime').textContent = q.date ? `撮影時刻 ${new Date(q.date).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}` : ''
  $('hintCopy').hidden = !word
  $('hintCopy').textContent = 'コピー'
  $('hintCopy').onclick = async () => { await navigator.clipboard.writeText(word); $('hintCopy').textContent = 'コピーしました' }
  const map = $<HTMLAnchorElement>('hintMap')
  map.hidden = q.lat == null
  if (q.lat != null) map.href = `https://maps.apple.com/?ll=${q.lat},${q.lng}&q=${encodeURIComponent('ここで撮影')}`
  $<HTMLDialogElement>('hint').showModal()
}

render()
