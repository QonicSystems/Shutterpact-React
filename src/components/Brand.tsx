export function Brand({ stacked = false }: { stacked?: boolean }) {
  return (
    <img
      className={stacked ? 'studio-logo stacked' : 'studio-logo'}
      src={stacked ? '/images/brand-stacked.svg' : '/images/brand.svg'}
      alt="ShutterPact"
      width={stacked ? 104 : 208}
      height={stacked ? 104 : 34}
    />
  )
}
