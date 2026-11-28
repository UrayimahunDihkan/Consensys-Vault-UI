import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { keccak256, toBytes } from 'viem'
import { formatAddress } from '../utils/format'

type ProposalType = 'transfer' | 'name' | 'membership'

const ProposalTypeEnum = {
  Transfer: 0,
  Name: 1,
  Membership: 2,
} as const

type ProposalTypeCode = typeof ProposalTypeEnum[keyof typeof ProposalTypeEnum]

const proposalTypeToCode: Record<ProposalType, ProposalTypeCode> = {
  transfer: ProposalTypeEnum.Transfer,
  name: ProposalTypeEnum.Name,
  membership: ProposalTypeEnum.Membership,
}

const codeToProposalType: Record<number, ProposalType> = {
  [ProposalTypeEnum.Transfer]: 'transfer',
  [ProposalTypeEnum.Name]: 'name',
  [ProposalTypeEnum.Membership]: 'membership',
}

interface Post {
  db_id: string
  hash: string
  author: string
  content: string
  proposalType: ProposalType
  createdAt: string
}

const STORAGE_KEY = 'smart-wallet-community-posts'
const CREATE_POST_URL = 'http://localhost:8081/wallet/create-post'

function createFallbackId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function normalizePost(post: Partial<Post> & { proposalType?: ProposalType | number }): Post {
  const dbId = post.db_id || createFallbackId()
  const normalizedProposalType = typeof post.proposalType === 'number'
    ? codeToProposalType[post.proposalType] || 'name'
    : post.proposalType || 'name'

  return {
    db_id: dbId,
    hash: post.hash || dbId,
    author: post.author || '',
    content: post.content || '',
    proposalType: normalizedProposalType,
    createdAt: post.createdAt || new Date().toISOString(),
  }
}

function loadPosts(): Post[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return []
    const parsed = JSON.parse(saved) as Array<Partial<Post>>
    return parsed.map(normalizePost)
  } catch {
    return []
  }
}

const proposalLabels: Record<ProposalType, string> = {
  transfer: 'Transfer',
  name: 'Name',
  membership: 'Membership',
}

export function PostsPage({ onBack }: { onBack: () => void }) {
  const { address, isConnected } = useAccount()
  const [posts, setPosts] = useState<Post[]>(loadPosts)
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [content, setContent] = useState('')
  const [proposalType, setProposalType] = useState<ProposalType>('transfer')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(posts))
  }, [posts])

  const closeComposer = () => {
    setIsComposerOpen(false)
    setContent('')
    setProposalType('transfer')
    setSubmitError('')
  }

  const submitPost = async () => {
    const trimmed = content.trim()
    if (!trimmed || !address || isSubmitting) return

    setIsSubmitting(true)
    setSubmitError('')

    try {
      const proposalTypeCode = proposalTypeToCode[proposalType]
      const postHash = keccak256(toBytes(JSON.stringify({
        author: address,
        content: trimmed,
        proposalType: proposalTypeCode,
      })))

      const response = await fetch(CREATE_POST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hash: postHash,
          author: address,
          content: trimmed,
          proposalType: proposalTypeCode,
        }),
      })

      if (!response.ok) {
        throw new Error(`Create post failed (${response.status})`)
      }

      const result = await response.json() as (Partial<Post> & { proposalType?: ProposalType | number }) | { post?: Partial<Post> & { proposalType?: ProposalType | number } }
      const returnedPost: Partial<Post> & { proposalType?: ProposalType | number } = 'post' in result
        ? (result.post || {})
        : result as Partial<Post> & { proposalType?: ProposalType | number }
      const newPost = normalizePost({
        ...returnedPost,
        author: returnedPost.author || address,
        content: returnedPost.content || trimmed,
        proposalType: returnedPost.proposalType ?? proposalType,
        createdAt: returnedPost.createdAt || new Date().toISOString(),
      })

      setPosts((current) => [newPost, ...current.filter((post) => post.db_id !== newPost.db_id)])
      closeComposer()
    } catch (error) {
      console.error(error)
      setSubmitError(error instanceof Error ? error.message : 'Unable to create post')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="w-full max-w-3xl min-h-screen py-6 px-4">
      <div className="flex items-center justify-between mb-6">
        <button onClick={onBack} className="text-sm text-gray-300 hover:text-orange-400 transition-colors">
          ← Back to Vault
        </button>
        <h1 className="text-xl font-bold text-white">Community Posts</h1>
        <button
          onClick={() => setIsComposerOpen(true)}
          disabled={!isConnected}
          className="px-4 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-all"
        >
          New Post
        </button>
      </div>

      <section className="space-y-4">
        {posts.length === 0 ? (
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
                  {proposalLabels[post.proposalType] || 'Name'}
                </span>
              </div>
              <time className="text-xs text-gray-500" dateTime={post.createdAt}>
                {new Date(post.createdAt).toLocaleString()}
              </time>
            </div>
            <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">{post.content}</p>
          </article>
        ))}
      </section>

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
              <option value="transfer">Transfer</option>
              <option value="name">Name</option>
              <option value="membership">Membership</option>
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
