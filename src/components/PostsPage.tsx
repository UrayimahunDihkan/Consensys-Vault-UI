import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { formatAddress } from '../utils/format'

type ProposalType = 'transfer' | 'name' | 'membership'

interface Post {
  db_id: string
  author: string
  content: string
  proposalType: ProposalType
  createdAt: string
}

const STORAGE_KEY = 'smart-wallet-community-posts'

function loadPosts(): Post[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return []
    const parsed = JSON.parse(saved) as Array<Partial<Post>>
    return parsed.map((post) => ({
      db_id: post.db_id || `${Date.now()}-${Math.random()}`,
      author: post.author || '',
      content: post.content || '',
      proposalType: post.proposalType || 'name',
      createdAt: post.createdAt || new Date().toISOString(),
    }))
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

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(posts))
  }, [posts])

  const closeComposer = () => {
    setIsComposerOpen(false)
    setContent('')
    setProposalType('transfer')
  }

  const submitPost = () => {
    const trimmed = content.trim()
    if (!trimmed || !address) return

    setPosts((current) => [
      {
        db_id: `${Date.now()}-${Math.random()}`,
        author: address,
        content: trimmed,
        proposalType,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ])
    closeComposer()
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
              <button onClick={closeComposer} className="text-gray-400 hover:text-white text-xl">×</button>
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
              className="w-full resize-none bg-[#0a0a0a] border border-[#333] rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-orange-500 transition-colors"
            />
            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-gray-500">{content.length}/1000</span>
              <div className="flex gap-3">
                <button onClick={closeComposer} className="px-4 py-2 bg-[#222] hover:bg-[#333] text-white rounded-lg text-sm transition-all">
                  Cancel
                </button>
                <button
                  onClick={submitPost}
                  disabled={!content.trim()}
                  className="px-5 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-all"
                >
                  Publish
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
