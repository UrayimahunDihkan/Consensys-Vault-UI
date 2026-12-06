import { useEffect, useRef, useState } from 'react'
import { searchPostByHash, type Post } from '../api/posts'

const EMPTY: Record<string, Post> = {}

/**
 * 批量按 hash 反查社区帖子（链上 memo → 帖子）。
 * 返回小写 hash -> Post 的映射；查不到的不出现在表里，调用方据此决定是否展示。
 */
export function useLinkedPosts(hashes: string[]): Record<string, Post> {
  const key = hashes.join('|')
  const [posts, setPosts] = useState<Record<string, Post>>({})
  // 避免 hash 变化时旧请求结果覆盖新结果
  const requestSeq = useRef(0)

  useEffect(() => {
    if (!key) return

    const seq = ++requestSeq.current
    const unique = Array.from(new Set(key.split('|').filter(Boolean)))

    void (async () => {
      const results = await Promise.all(
        unique.map(async (hash) => {
          try {
            return [hash, await searchPostByHash(hash)] as const
          } catch {
            // 单条查询失败不影响其它提案的展示
            return [hash, null] as const
          }
        }),
      )
      if (seq !== requestSeq.current) return

      setPosts(
        Object.fromEntries(
          results
            .filter((entry): entry is readonly [string, Post] => Boolean(entry[1]))
            .map(([hash, post]) => [hash.toLowerCase(), post] as const),
        ),
      )
    })()
  }, [key])

  return key ? posts : EMPTY
}
