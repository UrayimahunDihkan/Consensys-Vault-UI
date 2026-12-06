/**
 * 社区帖子后端（/wallet/*）访问层。
 * 地址解析、字段映射、错误处理集中在这里，组件只消费 Post 领域对象。
 */

/** 与链上 ProposalSign.Proposal 枚举保持一致：0=ORG_NAME_CHANG, 1=TRANSFER, 2=MEMBERSHIP */
export type PostProposalType = 'name' | 'transfer' | 'membership'

export const POST_TYPE_CODE: Record<PostProposalType, number> = {
  name: 0,
  transfer: 1,
  membership: 2,
}

export const CODE_TO_POST_TYPE: Record<number, PostProposalType> = {
  0: 'name',
  1: 'transfer',
  2: 'membership',
}

export const POST_TYPE_LABEL: Record<PostProposalType, string> = {
  name: 'Name',
  transfer: 'Transfer',
  membership: 'Membership',
}

export interface Post {
  db_id: string
  hash: string
  author: string
  content: string
  proposalType: PostProposalType
  createdAt: string
}

/** 后端返回的单条帖子结构（PascalCase） */
export interface ApiPost {
  Id: number | string
  Hash: string
  Author: string
  PostType: number
  Content: string
  CreatedAt: string
}

export interface PostsPageResult {
  total: number
  page: number
  size: number
  posts: Post[]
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
export const API_BASE = import.meta.env.DEV
  ? ''
  : configuredApiBase === undefined
    ? DEFAULT_API_BASE
    : configuredApiBase.trim().replace(/\/+$/, '')

export const PAGE_SIZE = 20
export const POSTS_URL = `${API_BASE}/wallet/posts`
export const CREATE_POST_URL = `${API_BASE}/wallet/create-post`
export const EDIT_POST_URL = `${API_BASE}/wallet/edit-post`
export const DELETE_POST_URL = `${API_BASE}/wallet/delete-post`
export const SEARCH_URL = `${API_BASE}/wallet/search-by-hash`

export function mapApiPost(post: ApiPost): Post {
  return {
    db_id: String(post.Id),
    hash: post.Hash ?? '',
    author: post.Author ?? '',
    content: post.Content ?? '',
    proposalType: CODE_TO_POST_TYPE[Number(post.PostType)] ?? 'name',
    createdAt: post.CreatedAt ?? '',
  }
}

/** 后端错误体是 {"error": "..."}，尽量把原始信息透出给用户 */
export async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string }
    return data?.error || data?.message || `${fallback} (${response.status})`
  } catch {
    return `${fallback} (${response.status})`
  }
}

/** 分页拉取帖子列表 */
export async function fetchPostsPage(page: number): Promise<PostsPageResult> {
  const response = await fetch(`${POSTS_URL}?page=${page}&size=${PAGE_SIZE}`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    throw new Error(await readError(response, 'Load posts failed'))
  }

  const data = (await response.json()) as PostsResponse
  const list = Array.isArray(data?.list) ? data.list : []

  return {
    total: Number(data?.total) || 0,
    page: Number(data?.page) || page,
    size: Number(data?.size) || PAGE_SIZE,
    posts: list.map(mapApiPost),
  }
}

/**
 * 按 hash 精确查单条帖子。
 * 返回 null 表示查无此帖（后端对未命中返回 500 {"error":"query failed"}，也按未命中处理）。
 */
export async function searchPostByHash(hash: string): Promise<Post | null> {
  const response = await fetch(SEARCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ hash }),
  })

  if (response.status === 404) {
    // 业务 404（JSON）= 查无此项；Go 默认的纯文本 404 说明路由缺失，仍视为错误
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      throw new Error(`Search failed (404): ${SEARCH_URL} 未实现`)
    }
    return null
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    if (response.status === 500 && text.includes('query failed')) return null
    throw new Error(`Search failed (${response.status}): ${text.slice(0, 120)}`)
  }

  const payload = (await response.json()) as SearchResponse
  const found = payload?.data
  // 空对象 / null 视为查无结果
  return found && (found.Hash || found.Id) ? mapApiPost(found) : null
}

export interface CreatePostInput {
  hash: string
  author: string
  content: string
  proposalType: PostProposalType
}

/** 创建帖子（请求字段 ProposalType，返回体字段是 PostType） */
export async function createPost(input: CreatePostInput): Promise<void> {
  const response = await fetch(CREATE_POST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Hash: input.hash,
      Author: input.author,
      Content: input.content,
      ProposalType: POST_TYPE_CODE[input.proposalType],
    }),
  })
  if (!response.ok) {
    throw new Error(await readError(response, 'Create post failed'))
  }
}

export interface EditPostInput {
  id: string
  hash: string
  author: string
  content: string
  proposalType: PostProposalType
}

/** 编辑帖子（后端只认 id，hash/author 仅按文档透传） */
export async function editPost(input: EditPostInput): Promise<void> {
  const response = await fetch(EDIT_POST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      id: Number(input.id),
      hash: input.hash,
      author: input.author,
      content: input.content,
      proposalType: POST_TYPE_CODE[input.proposalType],
    }),
  })
  if (!response.ok) {
    throw new Error(await readError(response, 'Update post failed'))
  }
}

/** 删除帖子 */
export async function deletePost(id: string): Promise<void> {
  const response = await fetch(DELETE_POST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ id: Number(id) }),
  })
  if (!response.ok) {
    throw new Error(await readError(response, 'Delete post failed'))
  }
}
