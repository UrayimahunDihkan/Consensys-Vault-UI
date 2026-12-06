import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount } from 'wagmi'
import { keccak256, toBytes } from 'viem'
import { formatAddress, formatDateTime, formatHash } from '../utils/format'
import {
  PAGE_SIZE,
  POST_TYPE_CODE,
  POST_TYPE_LABEL,
  createPost,
  deletePost,
  editPost,
  fetchPostsPage,
  searchPostByHash,
  type Post,
  type PostProposalType,
} from '../api/posts'

const proposalLabels = POST_TYPE_LABEL

const proposalOptions: { value: PostProposalType; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'membership', label: 'Membership' },
]

interface PostsPageProps {
  onBack: () => void
  /** 从帖子发起链上提案（memo = 帖子 hash） */
  onPropose?: (post: Post) => void
}

export function PostsPage({ onBack, onPropose }: PostsPageProps) {
  const { address, isConnected } = useAccount()
  const [posts, setPosts] = useState<Post[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [content, setContent] = useState('')
  const [proposalType, setProposalType] = useState<PostProposalType>('name')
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
        const post = await searchPostByHash(hash)
        if (seq !== requestSeq.current) return
        setPosts(post ? [post] : [])
        setTotal(post ? 1 : 0)
        setPage(1)
        setActiveHash(hash)
        return
      }

      const result = await fetchPostsPage(targetPage)
      if (seq !== requestSeq.current) return

      setPosts(result.posts)
      setTotal(result.total)
      setPage(result.page)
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
      const proposalTypeCode = POST_TYPE_CODE[proposalType]

      if (editingPost) {
        await editPost({
          id: editingPost.db_id,
          hash: editingPost.hash,
          author: editingPost.author,
          content: trimmed,
          proposalType,
        })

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

      await createPost({
        hash: postHash,
        author: address,
        content: trimmed,
        proposalType,
      })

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
      await deletePost(post.db_id)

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
                {formatDateTime(post.createdAt)}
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

              <div className="ml-auto flex items-center gap-1 shrink-0">
                {onPropose && (
                  <button
                    onClick={() => onPropose(post)}
                    disabled={!isConnected}
                    title={isConnected ? 'Create an on-chain proposal from this post' : 'Connect a wallet to propose'}
                    className="px-2 py-0.5 rounded text-[10px] font-medium bg-orange-500/15 hover:bg-orange-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-orange-300 border border-orange-500/30 transition-colors"
                  >
                    Propose
                  </button>
                )}
                {isAuthor && (
                  confirmDeleteId === post.db_id ? (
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
                  )
                )}
              </div>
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
              onChange={(event) => setProposalType(event.target.value as PostProposalType)}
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