// src/components/ProposalList.tsx
import { useMemo } from 'react'
import { formatUnits } from 'viem'
import type { Post } from '../api/posts'
import { ZERO_BYTES32 } from '../constants'
import { formatHash } from '../utils/format'

export type ProposalType = 'changeOrgName' | 'transfer' | 'addMember'

export interface Proposal {
  hash: `0x${string}`
  type: ProposalType
  applicant: `0x${string}`
  title: string
  description: string
  infos: readonly string[]
  // 转账专属字段
  transferTo?: `0x${string}`
  transferCurrency?: `0x${string}`
  transferAmount?: bigint
  // 👇 Membership 专属字段
  membershipAddr?: `0x${string}`
  membershipProposal?: number // 0=ADD_MEMBER, 1=DELETE_MEMBER
  
  signatures: readonly `0x${string}`[]
  /** 链上 memo：社区帖子的 hash，普通提案为 0x0 */
  proposalHash?: `0x${string}`
  execFlow: number  // 0=Pending, 1=Partial, 2=Completed, 3=Executed
  enumValue: number
}

interface ProposalListProps {
  proposals: Proposal[]
  formatAddress: (addr?: string) => string
  onSign: (proposal: Proposal) => void 
  onExecute: (proposal: Proposal) => void
  executingHash: string | null
  isCurrentUserSigner: boolean // 👈 新增：当前钱包是否是 Signer
  /** memo hash（小写）-> 关联的社区帖子 */
  linkedPosts?: Record<string, Post>
  /** 点击 memo 关联的帖子 */
  onOpenPost?: (post: Post) => void
}

const TYPE_LABEL: Record<ProposalType, string> = {
  changeOrgName: 'NAME',
  transfer: 'TRANSFER',
  addMember: 'MEMBERSHIP',
}

export function ProposalList({ 
  proposals, 
  formatAddress, 
  onSign, 
  onExecute, 
  executingHash,
  isCurrentUserSigner, // 👈 接收这个新参数
  linkedPosts,
  onOpenPost,
}: ProposalListProps) {
  const rendered = useMemo(() => proposals, [proposals])

  if (rendered.length === 0) {
    return (
      <div className="hidden lg:flex flex-col gap-6 w-64">
        <div className="text-center p-6 border-2 border-dashed border-[#2a2a2a] rounded-xl text-gray-600 text-sm">
          No active proposals.<br />Use actions above.
        </div>
      </div>
    )
  }

  return (
    <div className="hidden lg:flex flex-col gap-6 w-64">
      {rendered.map((prop, index) => {
        const linkedPost = prop.proposalHash
          ? linkedPosts?.[prop.proposalHash.toLowerCase()]
          : undefined
        const isExecuted = prop.execFlow === 3
        const isSignComplete = prop.execFlow === 2
        const isPartial = prop.execFlow === 1

        // 所有的类型都可以签名和执行
        const isActionable = prop.type === 'changeOrgName' || prop.type === 'transfer' || prop.type === 'addMember'

        return (
          <div
            key={prop.hash}
            className={`relative w-full p-5 rounded-lg shadow-xl text-gray-800 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl animate-[fadeIn_0.3s_ease-out] ${
              isExecuted ? 'bg-gray-300 opacity-80' : 'bg-yellow-200'
            }`}
            style={{
              transform: `rotate(${index % 2 === 0 ? '-2deg' : '2deg'})`,
              zIndex: 10 - index,
            }}
          >
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-16 h-6 bg-white/50 backdrop-blur-sm -rotate-2 shadow-sm pointer-events-none"></div>

            <h3 className="font-bold text-sm mb-2 flex items-center justify-between border-b border-black/10 pb-2">
              <span className="truncate">{prop.title}</span>
              <span className="text-[10px] bg-white/60 px-1.5 py-0.5 rounded font-mono">
                {TYPE_LABEL[prop.type]}
              </span>
            </h3>

            <p className="text-xs text-gray-700 leading-tight mb-2">
              {prop.description}
            </p>

            <div className="space-y-1.5 text-[10px] text-gray-700 mb-3">
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Applicant</span>
                <span className="font-mono truncate">{formatAddress(prop.applicant)}</span>
              </div>

              {/* 名字修改的展示 */}
              {prop.type === 'changeOrgName' && prop.infos[0] !== undefined && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">New name</span>
                  <span className="truncate font-medium">{prop.infos[0] || '(empty)'}</span>
                </div>
              )}

              {/* 转账的展示 */}
              {prop.type === 'transfer' && prop.transferTo && (
                <>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">To</span>
                    <span className="font-mono truncate" title={prop.transferTo}>
                      {formatAddress(prop.transferTo)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">Amount</span>
                    <span className="font-mono font-medium">
                      {prop.transferAmount ? formatUnits(prop.transferAmount, 18) : '0'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">Token</span>
                    <span className="font-mono truncate" title={prop.transferCurrency}>
                      {prop.transferCurrency === '0x0000000000000000000000000000000000000000' ? 'RBTC' : formatAddress(prop.transferCurrency)}
                    </span>
                  </div>
                </>
              )}

              {/* 👇 Membership 的展示 */}
              {prop.type === 'addMember' && prop.membershipAddr && (
                <>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">Action</span>
                    <span className={`font-semibold ${prop.membershipProposal === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {prop.membershipProposal === 0 ? 'Add Member' : 'Remove Member'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">The member</span>
                    <span className="font-mono truncate" title={prop.membershipAddr}>
                      {formatAddress(prop.membershipAddr)}
                    </span>
                  </div>
                </>
              )}

              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Signatures</span>
                <span className="font-mono">{prop.signatures.length}</span>
              </div>

              {prop.proposalHash && prop.proposalHash !== ZERO_BYTES32 && (
                <div className="space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">Memo</span>
                    <span className="font-mono truncate" title={prop.proposalHash}>
                      {formatHash(prop.proposalHash)}
                    </span>
                  </div>

                  {linkedPost && (
                    <button
                      type="button"
                      onClick={() => onOpenPost?.(linkedPost)}
                      title={`Open community post ${linkedPost.hash}`}
                      className="w-full flex justify-between items-center gap-2 -mx-1 px-1 py-0.5 rounded hover:bg-black/5 transition-colors"
                    >
                      <span className="text-gray-500 shrink-0">Post</span>
                      <span className="font-mono truncate text-purple-800 underline decoration-purple-800/40 underline-offset-2">
                        {formatHash(linkedPost.hash)}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {prop.signatures.length > 0 && (
                <div>
                  <div className="text-gray-500 mb-0.5">Signers</div>
                  <div className="space-y-0.5">
                    {prop.signatures.map((s, i) => (
                      <div
                        key={`${prop.hash}-sig-${i}`}
                        className="font-mono truncate bg-white/40 px-1.5 py-0.5 rounded"
                        title={s}
                      >
                        {i + 1}. {formatAddress(s)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Status</span>
                <span className={`font-semibold ${
                  isExecuted ? 'text-gray-500' : 
                  isSignComplete ? 'text-emerald-700' : 
                  isPartial ? 'text-blue-600' : 'text-amber-700'
                }`}>
                  {isExecuted ? 'Executed' : 
                   isSignComplete ? 'Sign completed' : 
                   isPartial ? 'Sign partially completed' : 'Pending sign'}
                </span>
              </div>
            </div>

            {/* 👇 签名按钮：如果是 Signer 才显示并可用，否则置灰 */}
            {isActionable && (prop.execFlow === 0 || prop.execFlow === 1) && (
              <button
                onClick={() => onSign(prop)}
                disabled={!isCurrentUserSigner}
                className={`w-full py-1 text-[11px] font-bold tracking-widest uppercase rounded transition-colors flex items-center justify-center gap-1.5 ${
                  isCurrentUserSigner 
                    ? 'text-emerald-800 hover:bg-emerald-800/10 hover:text-emerald-900'
                    : 'text-gray-400 cursor-not-allowed bg-black/5'
                }`}
                title={!isCurrentUserSigner ? "Only DAO Signers can sign proposals." : ""}
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
                {isCurrentUserSigner ? 'Sign Here' : 'Not a Signer'}
              </button>
            )}

            {/* 执行按钮 (不需要限制权限，因为执行通常是公开的，且只执行已签满的提案) */}
            {isActionable && isSignComplete && !isExecuted && (
              <button
                onClick={() => onExecute(prop)}
                disabled={executingHash === prop.hash}
                className="w-full py-1 text-blue-900 hover:bg-blue-900/10 hover:text-blue-950 disabled:opacity-50 text-[11px] font-bold tracking-widest uppercase rounded transition-colors flex items-center justify-center gap-1.5"
              >
                {executingHash === prop.hash ? (
                  'Executing...'
                ) : (
                  <>
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Execute
                  </>
                )}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}