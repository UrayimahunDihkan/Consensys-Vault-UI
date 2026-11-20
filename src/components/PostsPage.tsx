import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { formatAddress } from '../utils/format'

interface Post {
  id: string
  author: string
  content: string
  createdAt: string
}

const STORAGE_KEY = 'smart-wallet-community-posts'

function loadPosts(): Post[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? JSON.parse(saved) : []
  } catch {
    return []
  }
}

export function PostsPage({ onBack }: { onBack: () => void }) {
  const { address, isConnected } = useAccount()
  const [posts, setPosts] = useState<Post[]>(loadPosts)
  const [content, setContent] = useState('')

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(posts))
  }, [posts])

  const submitPost = () => {
    const trimmed = content.trim()
    if (!trimmed || !address) return

    setPosts((current) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        author: address,
        content: trimmed,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ])
    setContent('')
  }

  return (
    <main className="w-full max-w-3xl min-h-screen py-6 px-4">
      <div className="flex items-center justify-between mb-6">
        <button onClick={onBack} className="text-sm text-gray-300 hover:text-orange-400 transition-colors">
          ← Back to Vault
        </button>
        <h1 className="text-xl font-bold text-white">Community Posts</h1>
        <div className="w-24" />
      </div>

      <section className="bg-[#111111]/90 border border-[#2a2a2a] rounded-2xl p-5 mb-6">
        <h2 className="text-sm font-semibold text-white mb-3">Share something</h2>
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder={isConnected ? 'Write a post...' : 'Connect your wallet to post'}
          disabled={!isConnected}
          maxLength={1000}
          rows={4}
          className="w-full resize-none bg-[#0a0a0a] border border-[#333] rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-orange-500 transition-colors disabled:opacity-50"
        />
        <div className="flex items-center justify-between mt-3">
          <span className="text-xs text-gray-500">{content.length}/1000</span>
          <button
            onClick={submitPost}
            disabled={!isConnected || !content.trim()}
            className="px-5 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-all"
          >
            Publish
          </button>
        </div>
      </section>

      <section className="space-y-4">
        {posts.length === 0 ? (
          <div className="text-center py-12 border-2 border-dashed border-[#2a2a2a] rounded-xl text-gray-500 text-sm">
            No posts yet. Be the first to share something.
          </div>
        ) : posts.map((post) => (
          <article key={post.id} className="bg-[#111111]/90 border border-[#2a2a2a] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-4 mb-3">
              <span className="font-mono text-sm text-orange-300" title={post.author}>
                {formatAddress(post.author)}
              </span>
              <time className="text-xs text-gray-500" dateTime={post.createdAt}>
                {new Date(post.createdAt).toLocaleString()}
              </time>
            </div>
            <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">{post.content}</p>
          </article>
        ))}
      </section>
    </main>
  )
}
