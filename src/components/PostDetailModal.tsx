import { useState } from 'react'
import { POST_TYPE_LABEL, type Post } from '../api/posts'
import { formatAddress, formatDateTime, formatHash } from '../utils/format'

interface PostDetailModalProps {
  isOpen: boolean
  post: Post | null
  onClose: () => void
}

/** 链上提案 memo 关联的社区帖子详情 */
export function PostDetailModal({ isOpen, post, onClose }: PostDetailModalProps) {
  const [copied, setCopied] = useState(false)

  if (!isOpen || !post) return null

  const handleCopyHash = async () => {
    try {
      await navigator.clipboard.writeText(post.hash)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // 剪贴板不可用（非 https / 无权限）时静默失败
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111] border border-[#333] rounded-2xl p-6 w-full max-w-md shadow-2xl animate-[fadeIn_0.2s_ease-out]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-bold text-white">Community Post</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors text-xl leading-none">×</button>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <span className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] uppercase tracking-wide">
            {POST_TYPE_LABEL[post.proposalType]}
          </span>
          <span className="font-mono text-xs text-orange-300" title={post.author}>
            {formatAddress(post.author)}
          </span>
          <time className="ml-auto text-xs text-gray-500" dateTime={post.createdAt} title={post.createdAt}>
            {formatDateTime(post.createdAt)}
          </time>
        </div>

        <p className="text-sm text-gray-200 whitespace-pre-wrap break-words max-h-64 overflow-y-auto mb-4">
          {post.content}
        </p>

        <div className="pt-3 border-t border-[#242424] flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wide text-gray-600 shrink-0">Hash</span>
          <button
            onClick={() => void handleCopyHash()}
            title={post.hash}
            className="group font-mono text-[11px] text-gray-400 hover:text-orange-400 transition-colors flex items-center gap-1.5 min-w-0"
          >
            <span className="truncate">{formatHash(post.hash)}</span>
            <svg className="w-3.5 h-3.5 text-gray-600 group-hover:text-orange-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </button>
          {copied && <span className="text-[10px] text-emerald-400 shrink-0">Copied!</span>}
        </div>
      </div>
    </div>
  )
}
