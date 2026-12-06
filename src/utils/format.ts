export const formatAddress = (addr?: string) => {
  if (!addr) return ''
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`
}

export const formatLongAddress = (addr: string) => {
  if (!addr) return ''
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`
}

/** 0xf6713c4e…997e -> 0xf671....997e（非 32 字节 hex 原样返回） */
export const formatHash = (hash?: string) => {
  if (!hash) return ''
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return hash
  return `${hash.slice(0, 6)}....${hash.slice(-4)}`
}

export const formatDateTime = (value?: string) => {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString()
}
