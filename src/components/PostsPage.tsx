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

const DEFAULT_API_BASE = 'http://111.170.33.3:7999'
// 开发环境走 vite 的 /wallet 反向代理（同源，规避后端缺 CORS 头）；构建产物直连后端地址。
const API_BASE = (import.meta.env.DEV ? '' : (import.meta.env.VITE_WALLET_API_URL || DEFAULT_API_BASE)).replace(/\/+$/, '')
const POSTS_URL = `${API_BASE}/wallet/posts`
const CREATE_POST_URL = `${API_BASE}/wallet/create-post`
const PAGE_SIZE = 20

function formatDate(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString()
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

  // 避免并发请求时旧响应覆盖新响应
  const requestSeq = useRef(0)

  const fetchPosts = useCallback(async (targetPage: number) => {
    const seq = ++requestSeq.current
    setIsLoading(true)
    setLoadError('')

    try {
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
    } catch (error) {
      if (seq !== requestSeq.current) return
      console.error(error)
      setLoadError(error instanceof Error ? error.message : 'Unable to load posts')
    } finally {
      if (seq === requestSeq.current) setIsLoading(false)
    }
  }, [])

  // 首屏加载：effect 只负责触发请求，状态由 fetchPosts 的异步流程更新。
  // 这里关闭 react(set-state-in-effect)：该规则会把「effect 内触发异步请求」误判为同步 setState。
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    void fetchPosts(1)
  }, [fetchPosts])

  const closeComposer = () => {
    setIsComposerOpen(false)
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
      const postHash = keccak256(toBytes(JSON.stringify({
        author: address,
        content: trimmed,
        proposalType: proposalTypeCode,
        at: Date.now(),
      })))

      // 字段名与 GET 返回的 PascalCase 保持一致（Go json 解码大小写不敏感）
      const response = await fetch(CREATE_POST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          Hash: postHash,
          Author: address,
          Content: trimmed,
          PostType: proposalTypeCode,
        }),
      })

      if (!response.ok) {
        throw new Error(`Create post failed (${response.status})`)
      }

      closeComposer()
      await fetchPosts(1)
    } catch (error) {
      console.error(error)
      setSubmitError(error instanceof Error ? error.message : 'Unable to create post')
    } finally {
      setIsSubmitting(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <main className="w-full max-w-3xl min-h-screen py-6 px-4">
      <div className="flex items-center justify-between mb-6">
        <button onClick={onBack} className="text-sm text-gray-300 hover:text-orange-400 transition-colors">
          ← Back to Vault
        </button>
        {/* <h1 className="text-xl font-bold text-white">Community Posts</h1> */}
        <button
          onClick={() => setIsComposerOpen(true)}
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
            onClick={() => void fetchPosts(page)}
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
            No posts yet. Be the first to share something.
          </div>
        ) : posts.map((post) => (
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
          </article>
        ))}
      </section>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 mt-6">
          <button
            onClick={() => void fetchPosts(page - 1)}
            disabled={page <= 1 || isLoading}
            className="px-4 py-2 bg-[#222] hover:bg-[#333] disabled:opacity-40 text-white rounded-lg text-sm transition-all"
          >
            Prev
          </button>
          <span className="text-xs text-gray-400">
            Page {page} / {totalPages}
          </span>
          <button
            onClick={() => void fetchPosts(page + 1)}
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
              <h2 className="text-lg font-bold text-white">Create Post</h2>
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
                  {isSubmitting ? 'Publishing...' : 'Publish'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}