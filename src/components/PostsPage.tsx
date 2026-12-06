import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount } from 'wagmi'
import { keccak256, toBytes } from 'viem'
import { formatAddress } from '../utils/format'

/**
 * 与链上 ProposalSign.Proposal 枚举保持一致：
 * 0 = ORG_NAME_CHANG, 1 = TRANSFER, 2 = MEMBERSHIP
 */
type ProposalType = 'name' | 'transfer' | 'membership'

const PROPOSAL_TYPE_CODE: Record<ProposalType, number> = {
  name: 0,
  transfer: 1,
  membership: 2,
}

const CODE_TO_PROPOSAL_TYPE: Record<number, ProposalType> = {
  0: 'name',
  1: 'transfer',
  2: 'membership',
}

interface Post {
  db_id: string
  hash: string
  author: string
  content: string
  proposalType: ProposalType
  createdAt: string
}

/** 后端 GET /wallet/posts 返回的单条帖子结构（PascalCase） */
interface ApiPost {
  Id: number | string
  Hash: string
  Author: string
  PostType: number
  Content: string
  CreatedAt: string
}

interface PostsResponse {
  total: number
  page: number
  size: number
  list: ApiPost[]
}

/** 后端 POST /wallet/search-by-hash 返回单条帖子 */
interface SearchResponse {
  data?: ApiPost | null
}

const DEFAULT_API_BASE = 'http://111.170.33.3:7999'
/**
 * 后端地址解析：
 * - 开发环境：始终用相对路径，走 vite 的 /wallet 代理（同源，不涉及 CORS）
 * - 生产 + VITE_WALLET_API_URL 显式留空：同样用相对路径，交给 nginx 反代 /wallet → 后端，彻底避开 CORS
 * - 生产 + 未设置该变量：直连 DEFAULT_API_BASE
 * - 生产 + 设置完整地址：直连该地址（需要后端返回 CORS 头）
 */
const configuredApiBase = import.meta.env.VITE_WALLET_API_URL as string | undefined
const API_BASE = import.meta.env.DEV
  ? ''
  : configuredApiBase === undefined
    ? DEFAULT_API_BASE
    : configuredApiBase.trim().replace(/\/+$/, '')
const POSTS_URL = `${API_BASE}/wallet/posts`
const CREATE_POST_URL = `${API_BASE}/wallet/create-post`
const EDIT_POST_URL = `${API_BASE}/wallet/edit-post`
const DELETE_POST_URL = `${API_BASE}/wallet/delete-post`
const SEARCH_URL = `${API_BASE}/wallet/search-by-hash`
const PAGE_SIZE = 20

/** 0xf6713c4e3c7960a1e6bff8bbf41b65a223dc4d3691db384b95520f96e1fb997e -> 0xf671....997e */
function formatHash(hash: string): string {
  if (!hash) return ''
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return hash
  return `${hash.slice(0, 6)}....${hash.slice(-4)}`
}

function formatDate(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString()
}

/** 后端错误体是 {"error": "..."}，尽量把原始信息透出给用户 */
async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string }
    return data?.error || data?.message || `${fallback} (${response.status})`
  } catch {
    return `${fallback} (${response.status})`
  }
}

function mapApiPost(post: ApiPost): Post {
  return {
    db_id: String(post.Id),
    hash: post.Hash ?? '',
    author: post.Author ?? '',
    content: post.Content ?? '',
    proposalType: CODE_TO_PROPOSAL_TYPE[Number(post.PostType)] ?? 'name',
    createdAt: post.CreatedAt ?? '',
  }
}

const proposalLabels: Record<ProposalType, string> = {
  name: 'Name',
  transfer: 'Transfer',
  membership: 'Membership',
}

const proposalOptions: { value: ProposalType; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'membership', label: 'Membership' },
]

export function PostsPage({ onBack }: { onBack: () => void }) {
  const { address, isConnected } = useAccount()
  const [posts, setPosts] = useState<Post[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [content, setContent] = useState('')
  const [proposalType, setProposalType] = useState<ProposalType>('name')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  // 编辑态：null 表示新建
  const [editingPost, setEditingPost] = useState<Post | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [mutatingId, setMutatingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null)

  // 顶部按 hash 搜索
  const [searchInput, setSearchInput] = useState('')
  const [activeHash, setActiveHash] = useState('')
  const [copiedHash, setCopiedHash] = useState<string | null>(null)

  // 避免并发请求时旧响应覆盖新响应
  const requestSeq = useRef(0)

  /**
   * 统一加载入口：
   * - 无 hash：GET /wallet/posts 分页列表
   * - 有 hash：POST /wallet/search-by-hash 单条精确查询
   */
  const loadPosts = useCallback(async (targetPage: number, hash = '') => {
    const seq = ++requestSeq.current
    setIsLoading(true)
    setLoadError('')

    try {
      if (hash) {
        const response = await fetch(SEARCH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ hash }),
        })

        // 后端若用 404 表示「查不到」，按业务空结果处理；但 Go 默认的纯文本 404 说明路由缺失，仍报错
        if (response.status === 404) {
          const contentType = response.headers.get('content-type') ?? ''
          if (contentType.includes('application/json')) {
            if (seq !== requestSeq.current) return
            setPosts([])
            setTotal(0)
            setPage(1)
            setActiveHash(hash)
            return
          }
          throw new Error(`Search failed (404): ${SEARCH_URL} 未实现`)
        }
        if (!response.ok) {
          const text = await response.text().catch(() => '')
          // 后端对「查无此 hash」目前返回 500 + {"error":"query failed"}，按空结果处理
          if (response.status === 500 && text.includes('query failed')) {
            if (seq !== requestSeq.current) return
            setPosts([])
            setTotal(0)
            setPage(1)
            setActiveHash(hash)
            return
          }
          throw new Error(`Search failed (${response.status}): ${text.slice(0, 120)}`)
        }

        const payload = (await response.json()) as SearchResponse
        if (seq !== requestSeq.current) return

        const found = payload?.data
        // 空对象 / null 视为查无结果
        const hasPost = Boolean(found && (found.Hash || found.Id))

        setPosts(hasPost ? [mapApiPost(found as ApiPost)] : [])
        setTotal(hasPost ? 1 : 0)
        setPage(1)
        setActiveHash(hash)
        return
      }

      const response = await fetch(`${POSTS_URL}?page=${targetPage}&size=${PAGE_SIZE}`, {
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) {
        throw new Error(`Load posts failed (${response.status})`)
      }

      const data = (await response.json()) as PostsResponse
      if (seq !== requestSeq.current) return

      const list = Array.isArray(data?.list) ? data.list : []

      setPosts(list.map(mapApiPost))
      setTotal(Number(data?.total) || 0)
      setPage(Number(data?.page) || targetPage)
      setActiveHash('')
    } catch (error) {
      if (seq !== requestSeq.current) return
      console.error(error)
      setLoadError(error instanceof Error ? error.message : 'Unable to load posts')
    } finally {
      if (seq === requestSeq.current) setIsLoading(false)
    }
  }, [])

  /** 按当前激活的搜索词重新加载当前页（翻页 / 重试 / 发帖后刷新都走这里） */
  const reload = useCallback((targetPage: number) => loadPosts(targetPage, activeHash), [loadPosts, activeHash])

  const submitSearch = () => {
    const hash = searchInput.trim()
    if (!hash) return
    void loadPosts(1, hash)
  }

  const clearSearch = () => {
    setSearchInput('')
    void loadPosts(1, '')
  }

  // 首屏加载：effect 只负责触发请求，状态由 loadPosts 的异步流程更新。
  // 这里关闭 react(set-state-in-effect)：该规则会把「effect 内触发异步请求」误判为同步 setState。
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    void loadPosts(1, '')
  }, [loadPosts])

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash)
      setCopiedHash(hash)
      setTimeout(() => setCopiedHash((current) => (current === hash ? null : current)), 2000)
    } catch {
      // 剪贴板不可用（非 https / 无权限）时静默失败
    }
  }

  const openCreateComposer = () => {
    setEditingPost(null)
    setContent('')
    setProposalType('name')
    setSubmitError('')
    setIsComposerOpen(true)
  }

  const openEditComposer = (post: Post) => {
    setEditingPost(post)
    setContent(post.content)
    setProposalType(post.proposalType)
    setSubmitError('')
    setActionError(null)
    setIsComposerOpen(true)
  }

  const closeComposer = () => {
    setIsComposerOpen(false)
    setEditingPost(null)
    setContent('')
    setProposalType('name')
    setSubmitError('')
  }

  const submitPost = async () => {
    const trimmed = content.trim()
    if (!trimmed || !address || isSubmitting) return

    setIsSubmitting(true)
    setSubmitError('')

    try {
      const proposalTypeCode = PROPOSAL_TYPE_CODE[proposalType]

      if (editingPost) {
        // 编辑：{ id, hash, author, content, proposalType }
        const response = await fetch(EDIT_POST_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            id: Number(editingPost.db_id),
            hash: editingPost.hash,
            author: editingPost.author,
            content: trimmed,
            proposalType: proposalTypeCode,
          }),
        })
        if (!response.ok) {
          throw new Error(await readError(response, 'Update post failed'))
        }

        closeComposer()
        await reload(activeHash ? 1 : page)
        return
      }

      const postHash = keccak256(toBytes(JSON.stringify({
        author: address,
        content: trimmed,
        proposalType: proposalTypeCode,
        at: Date.now(),
      })))

      // 注意：创建接口的字段名是 ProposalType（必填），返回体里却是 PostType
      const response = await fetch(CREATE_POST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          Hash: postHash,
          Author: address,
          Content: trimmed,
          ProposalType: proposalTypeCode,
        }),
      })

      if (!response.ok) {
        throw new Error(await readError(response, 'Create post failed'))
      }

      closeComposer()
      // 发完帖回到第一页；若处于搜索态则保留搜索条件
      await loadPosts(1, activeHash)
    } catch (error) {
      console.error(error)
      setSubmitError(error instanceof Error ? error.message : 'Unable to create post')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async (post: Post) => {
    if (mutatingId) return
    setMutatingId(post.db_id)
    setActionError(null)

    try {
      const response = await fetch(DELETE_POST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ id: Number(post.db_id) }),
      })
      if (!response.ok) {
        throw new Error(await readError(response, 'Delete post failed'))
      }

      setConfirmDeleteId(null)
      await reload(activeHash ? 1 : page)
    } catch (error) {
      console.error(error)
      setActionError({ id: post.db_id, message: error instanceof Error ? error.message : 'Delete failed' })
    } finally {
      setMutatingId(null)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const isSearching = Boolean(activeHash)

  return (
    <main className="w-full max-w-3xl min-h-screen py-6 px-4">
      {/* 顶部：按 Hash 搜索 */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-4">
        <div className="relative flex-1">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
          </svg>
          <input
            type="text"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') submitSearch() }}
            placeholder="Search by proposal hash (0x...)"
            spellCheck={false}
            className="w-full bg-[#0a0a0a] border border-[#333] rounded-xl pl-9 pr-9 py-2.5 text-sm text-white font-mono placeholder:font-sans placeholder:text-gray-500 outline-none focus:border-orange-500 transition-colors"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput('')}
              title="Clear"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-gray-500 hover:text-white transition-colors"
            >
              ×
            </button>
          )}
        </div>
        <button
          onClick={submitSearch}
          disabled={!searchInput.trim() || isLoading}
          className="px-4 py-2.5 bg-purple-500/15 hover:bg-purple-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-purple-200 border border-purple-500/30 rounded-xl text-sm font-medium transition-all"
        >
          Search
        </button>
        {isSearching && (
          <button
            onClick={clearSearch}
            disabled={isLoading}
            className="px-4 py-2.5 bg-[#222] hover:bg-[#333] disabled:opacity-40 text-gray-300 rounded-xl text-sm transition-all"
          >
            Reset
          </button>
        )}
      </div>

      {isSearching && (
        <div className="mb-4 flex items-center gap-2 text-xs text-gray-400">
          <span className="shrink-0">Filtered by hash:</span>
          <span className="font-mono text-purple-300 truncate" title={activeHash}>{activeHash}</span>
          <span className="shrink-0 text-gray-500">({total} result{total === 1 ? '' : 's'})</span>
        </div>
      )}

      <div className="flex items-center justify-between mb-6">
        <button onClick={onBack} className="text-sm text-gray-300 hover:text-orange-400 transition-colors">
          ← Back to Vault
        </button>
        {/* <h1 className="text-xl font-bold text-white">Community Posts</h1> */}
        <button
          onClick={openCreateComposer}
          disabled={!isConnected}
          className="px-4 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-all"
        >
          New Post
        </button>
      </div>

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg p-3">
          <span className="break-all">{loadError}</span>
          <button
            onClick={() => void reload(page)}
            className="shrink-0 px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 rounded transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      <section className="space-y-4">
        {isLoading ? (
          <div className="text-center py-12 text-gray-500 text-sm">Loading posts...</div>
        ) : posts.length === 0 ? (
          <div className="text-center py-12 border-2 border-dashed border-[#2a2a2a] rounded-xl text-gray-500 text-sm">
            {isSearching ? 'No posts found for this hash.' : 'No posts yet. Be the first to share something.'}
          </div>
        ) : posts.map((post) => {
          const isAuthor = Boolean(address) && post.author.toLowerCase() === address?.toLowerCase()
          return (
          <article key={post.db_id} className="bg-[#111111]/90 border border-[#2a2a2a] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-4 mb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm text-orange-300" title={post.author}>
                  {formatAddress(post.author)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] uppercase tracking-wide">
                  {proposalLabels[post.proposalType]}
                </span>
              </div>
              <time className="text-xs text-gray-500" dateTime={post.createdAt} title={post.createdAt}>
                {formatDate(post.createdAt)}
              </time>
            </div>
            <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">{post.content}</p>

            <div className="mt-3 pt-3 border-t border-[#242424] flex items-center gap-2">
              {post.hash && (
                <>
                  <span className="text-[10px] uppercase tracking-wide text-gray-600 shrink-0">Hash</span>
                  <button
                    onClick={() => void handleCopyHash(post.hash)}
                    title={post.hash}
                    className="relative group font-mono text-[11px] text-gray-400 hover:text-orange-400 transition-colors flex items-center gap-1.5 min-w-0"
                  >
                    <span className="truncate">{formatHash(post.hash)}</span>
                    {copiedHash === post.hash ? (
                      <svg className="w-3.5 h-3.5 text-emerald-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <svg className="w-3.5 h-3.5 text-gray-600 group-hover:text-orange-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    )}
                  </button>
                  {copiedHash === post.hash && (
                    <span className="text-[10px] text-emerald-400 shrink-0">Copied!</span>
                  )}
                </>
              )}

              {isAuthor && (
                <div className="ml-auto flex items-center gap-1 shrink-0">
                  {confirmDeleteId === post.db_id ? (
                    <>
                      <span className="text-[10px] text-gray-400 mr-0.5">Delete?</span>
                      <button
                        onClick={() => void handleDelete(post)}
                        disabled={mutatingId === post.db_id}
                        className="px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 text-rose-300 transition-colors"
                      >
                        {mutatingId === post.db_id ? '...' : 'Yes'}
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={mutatingId === post.db_id}
                        className="px-2 py-0.5 rounded text-[10px] bg-[#222] hover:bg-[#333] disabled:opacity-50 text-gray-300 transition-colors"
                      >
                        No
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => openEditComposer(post)}
                        disabled={Boolean(mutatingId)}
                        title="Edit this post"
                        className="px-2 py-0.5 rounded text-[10px] bg-[#222] hover:bg-[#333] disabled:opacity-50 text-gray-300 transition-colors"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(post.db_id)}
                        disabled={Boolean(mutatingId)}
                        title="Delete this post"
                        className="px-2 py-0.5 rounded text-[10px] bg-[#222] hover:bg-rose-500/15 disabled:opacity-50 text-gray-400 hover:text-rose-300 transition-colors"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {actionError?.id === post.db_id && (
              <p className="mt-2 text-[11px] text-rose-400 break-words">{actionError.message}</p>
            )}
          </article>
          )
        })}
      </section>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 mt-6">
          <button
            onClick={() => void reload(page - 1)}
            disabled={page <= 1 || isLoading}
            className="px-4 py-2 bg-[#222] hover:bg-[#333] disabled:opacity-40 text-white rounded-lg text-sm transition-all"
          >
            Prev
          </button>
          <span className="text-xs text-gray-400">
            Page {page} / {totalPages}
          </span>
          <button
            onClick={() => void reload(page + 1)}
            disabled={page >= totalPages || isLoading}
            className="px-4 py-2 bg-[#222] hover:bg-[#333] disabled:opacity-40 text-white rounded-lg text-sm transition-all"
          >
            Next
          </button>
        </div>
      )}

      {isComposerOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111] border border-[#333] rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white">{editingPost ? 'Edit Post' : 'Create Post'}</h2>
              <button onClick={closeComposer} disabled={isSubmitting} className="text-gray-400 hover:text-white disabled:opacity-40 text-xl">×</button>
            </div>

            <label className="text-xs text-gray-400 block mb-1">Proposal Type</label>
            <select
              value={proposalType}
              onChange={(event) => setProposalType(event.target.value as ProposalType)}
              className="w-full bg-[#0a0a0a] border border-[#333] rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-orange-500 transition-colors mb-3"
            >
              {proposalOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>

            <label className="text-xs text-gray-400 block mb-1">Content</label>
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Write a post..."
              maxLength={1000}
              rows={5}
              autoFocus
              disabled={isSubmitting}
              className="w-full resize-none bg-[#0a0a0a] border border-[#333] rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-orange-500 transition-colors disabled:opacity-50"
            />
            {submitError && (
              <p className="mt-2 text-xs text-rose-400 break-words">{submitError}</p>
            )}
            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-gray-500">{content.length}/1000</span>
              <div className="flex gap-3">
                <button onClick={closeComposer} disabled={isSubmitting} className="px-4 py-2 bg-[#222] hover:bg-[#333] disabled:opacity-40 text-white rounded-lg text-sm transition-all">
                  Cancel
                </button>
                <button
                  onClick={submitPost}
                  disabled={!content.trim() || isSubmitting}
                  className="px-5 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-all"
                >
                  {isSubmitting ? (editingPost ? 'Saving...' : 'Publishing...') : (editingPost ? 'Save' : 'Publish')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}