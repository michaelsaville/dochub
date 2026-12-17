"use client"

import AppShell from "@/components/AppShell"
import { SOURCE_DEFAULTS, SOURCE_DOMAINS } from "@/lib/source-colors"
import CastButton from "@/components/CastButton"
import IpamPanel from "@/components/IpamPanel"
import RackDiagram from "@/components/RackDiagram"
import MergedDocumentsPanel from "@/components/MergedDocumentsPanel"
import PortalUsersPanel from "@/components/PortalUsersPanel"
import PortalVaultPanel from "@/components/PortalVaultPanel"
import VendorPortalPanel from "@/components/VendorPortalPanel"
import FileSharesPanel from "@/components/FileSharesPanel"
import VpnPanel from "@/components/VpnPanel"
import PhonePanel from "@/components/PhonePanel"
import CameraPanel from "@/components/CameraPanel"
import WifiPanel from "@/components/WifiPanel"
import PtpPanel from "@/components/PtpPanel"
import SwitchPanel from "@/components/SwitchPanel"
import NetworkDiagramPanel from "@/components/NetworkDiagramPanel"
import CircuitsPanel from "@/components/CircuitsPanel"
import TabFilter from "@/components/TabFilter"
import ShareExternallyButton from "@/components/ShareExternallyButton"
import SearchModal from "@/components/SearchModal"
import CredentialReferences from "@/components/CredentialReferences"
import ExportCsvMenu from "@/components/ExportCsvMenu"
import LifecycleRunbooksCard from "@/components/LifecycleRunbooksCard"
import IdentityPanel from "@/components/IdentityPanel"
import { useSession } from "next-auth/react"
import { useState, useEffect, useRef } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import ClientOverview from "@/components/client/ClientOverview"
import SecretCopy from "@/components/client/SecretCopy"
import StatusTiles from "@/components/client/StatusTiles"
import ChangesCard from "@/components/client/ChangesCard"
import AssetDuplicatesBanner from "@/components/client/AssetDuplicatesBanner"
import BreezeOrgPicker from "@/components/client/BreezeOrgPicker"
import { rotationBadge } from "@/lib/rotation-policy"
import { pushRecent } from "@/lib/recents"
import { NETWORK_SUBS } from "@/components/Sidebar"
import { ipInCidr } from "@/lib/cidr"
import { statusColor } from "@/lib/asset-status"
import Link from "next/link"
import { ASSET_NAV_KEY } from "@/components/asset/AssetBits"
import LicenseSeats from "@/components/LicenseSeats"
import AppSeats from "@/components/AppSeats"
import CredentialPicker from "@/components/CredentialPicker"
import Sheet from "@/components/Sheet"

// Client-side mirror of lib/rotation.ts computeRotation (kept in-file so the
// Prisma-backed getRotationSettings never enters the client bundle). Uses the
// same defaults as the getSetting fallbacks; per-credential interval overrides
// still apply. The authoritative computation for the alerts feed / digest runs
// server-side with the live AppSetting policy.
const ROTATION_DEFAULT_DAYS = 90
const ROTATION_WARN_DAYS = 14
// Shared with the alerts feed + nightly digest (lib/rotation-policy.ts):
// never-rotated credentials are "unknown" (muted), not overdue.
function computeCredRotation(cred: any) {
  return rotationBadge(cred)
}

type Person = {
  id: string
  name: string
  email: string | null
  phone: string | null
  mobile: string | null
  m365Upn: string | null
  jobTitle: string | null
  role: string | null
  isPrimary: boolean
  isBilling: boolean
  isEscalation: boolean
  isActive: boolean
  notes: string | null
}

type PersonSummary = {
  assets: { id: string; name: string; status: string; make: string | null; model: string | null; assetType: { name: string } | null }[]
  credentials: { id: string; label: string; username: string | null; url: string | null }[]
  licenses: { id: string; name: string; vendor: string | null }[]
  applications: { id: string; name: string; vendor: string | null }[]
}

type Client = {
  id: string
  name: string
  type: "BUSINESS" | "RESIDENTIAL"
  notes: string | null
  isActive: boolean
  syncroId: string | null
  createdAt: string
  locations: { id: string; name: string; address: string | null; city: string | null; state: string | null }[]
  people: Person[]
  onboardingRunbookId: string | null
  offboardingRunbookId: string | null
  newClientRunbookId: string | null
}

type Asset = {
  id: string
  name: string
  friendlyName: string | null
  category: string
  assetTypeId: string | null
  assetType: { id: string; name: string; template: AssetTypeTemplate | null } | null
  personId: string | null
  person: { id: string; name: string } | null
  make: string | null
  model: string | null
  serial: string | null
  assetTag: string | null
  ipAddress: string | null
  macAddress: string | null
  vlan: string | null
  switchPort: string | null
  room: string | null
  purchaseDate: string | null
  status: string
  managementUrl: string | null
  splashtopUrl: string | null
  driverUrl: string | null
  isFavorite: boolean
  rdpEnabled: boolean
  rdpHost: string | null
  rdpPort: number | null
  vncEnabled: boolean
  vncHost: string | null
  vncPort: number | null
  warrantyExpiry: string | null
  endOfLife: string | null
  endOfSupport: string | null
  leaseEnd: string | null
  cost: number | null
  syncroAssetId: string | null
  dataSource: string | null
  notes: string | null
  firmwareVersion: string | null
  portCount: number | null
  os: string | null
  ram: string | null
  cpu: string | null
  storageCapacity: string | null
  customFields: Record<string, string> | null
  interfaces?: { id: string; name: string; macAddress: string | null; ipAddress: string | null }[]
}

type AssetTypeTemplate = {
  standardFields: string[]
  showSwitchPanel: boolean
  showCameraPhoto: boolean
  customFieldDefs: { key: string; label: string; type: string; required: boolean }[]
}

type AssetType = { id: string; name: string; template: AssetTypeTemplate | null }

const tabs = ["Dashboard", "Locations", "People", "Assets", "Credentials", "Licenses", "Subscriptions", "Applications", "Vendors", "Domains", "Network", "Remote Access", "Phone System", "Cameras", "Documents", "SOPs", "Portal", "Portal Vault", "Vendor Portal", "Audit Trail", "Client Settings"]

const categoryLabel: Record<string, string> = {
  COMPUTER: "Desktop",
  LAPTOP: "Laptop",
  SERVER: "Server",
  NAS: "NAS",
  NETWORK_GEAR: "Network",
  WIRELESS: "Wireless",
  PRINTER: "Printer",
  TABLET: "Tablet",
  PHONE_SYSTEM: "Phone System",
  PHONE_ENDPOINT: "Phone",
  WEBSITE: "Website",
  VPN: "VPN",
  OTHER: "Other",
}

const statusLabel: Record<string, string> = {
  ACTIVE: "Active",
  RETIRING: "Retiring",
  SUNSET: "Sunset",
  RETIRED: "Retired",
  IN_REPAIR: "In Repair",
  IN_STORAGE: "In Storage",
  STOLEN: "Stolen",
  LOST: "Lost",
  DISPOSED: "Disposed",
}

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Manual", SYNCRO: "Syncro", UNIFI: "Unifi",
  ITFLOW: "ITFlow", PAX8: "Pax8", PULSEWAY: "Pulseway",
  MERAKI: "Meraki", HPINSTANTON: "HP Instant On", SONICWALL: "SonicWall",
  SCOUT: "Scout", BREEZE: "Breeze",
}

// Metadata for all standard asset fields
const ASSET_FIELD_META: Record<string, { label: string; placeholder?: string; type?: string }> = {
  friendlyName:    { label: "Friendly Name",     placeholder: "e.g. Reception Desk" },
  make:            { label: "Make",               placeholder: "e.g. HP, Dell, Cisco" },
  model:           { label: "Model",              placeholder: "" },
  serial:          { label: "Serial Number",      placeholder: "" },
  assetTag:        { label: "Asset Tag",          placeholder: "" },
  ipAddress:       { label: "IP Address",         placeholder: "e.g. 192.168.1.10" },
  macAddress:      { label: "MAC Address",        placeholder: "e.g. AA:BB:CC:DD:EE:FF" },
  vlan:            { label: "VLAN",               placeholder: "e.g. 10" },
  switchPort:      { label: "Switch Port",        placeholder: "e.g. Gi1/0/5" },
  managementUrl:   { label: "Management URL",     placeholder: "https://" },
  splashtopUrl:    { label: "Splashtop URL",      placeholder: "" },
  driverUrl:       { label: "Driver / Download URL", placeholder: "https://" },
  firmwareVersion: { label: "Firmware Version",   placeholder: "" },
  portCount:       { label: "Port Count",         placeholder: "e.g. 24", type: "number" },
  os:              { label: "Operating System",   placeholder: "e.g. Windows 11 Pro" },
  ram:             { label: "RAM",                placeholder: "e.g. 16GB DDR5" },
  cpu:             { label: "CPU / Processor",    placeholder: "e.g. Intel i7-13700" },
  storageCapacity: { label: "Storage",            placeholder: "e.g. 512GB NVMe SSD" },
  purchaseDate:    { label: "Purchase Date",      type: "date" },
  warrantyExpiry:  { label: "Warranty Expiry",    type: "date" },
  room:            { label: "Room / Location",    placeholder: "e.g. Server Room A" },
  rdpEnabled:      { label: "RDP Enabled",        type: "checkbox" },
  vncEnabled:      { label: "VNC Enabled",        type: "checkbox" },
  notes:           { label: "Notes",              type: "textarea" },
  personId:        { label: "Person",              type: "person-select" },
}

// SOURCE_DEFAULTS + SOURCE_DOMAINS now live in @/lib/source-colors (one source of truth)

function formatUptime(seconds: number | null | undefined): string {
  if (!seconds) return "—"
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function SourceStamp({ sourceKey, color, label }: { sourceKey: string; color: string; label: string }) {
  const [failed, setFailed] = useState(false)
  const domain = SOURCE_DOMAINS[sourceKey]
  return (
    <span
      title={`Source: ${label}`}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        width: "20px", height: "20px", borderRadius: "4px",
        border: `1px solid ${color}55`,
        background: "rgba(255,255,255,0.07)",
        overflow: "hidden", flexShrink: 0, cursor: "default",
        boxShadow: `0 0 0 1px ${color}22`,
      }}
    >
      {domain && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`https://www.google.com/s2/favicons?domain=${domain}&sz=32`}
          width={14} height={14}
          alt={label}
          style={{ display: "block", imageRendering: "auto" }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span style={{ fontSize: "9px", fontWeight: 700, color, lineHeight: 1 }}>{label[0]}</span>
      )}
    </span>
  )
}

function sourceTag(
  dataSource?: string | null,
  fallbackSyncroId?: string | null,
  fallbackPax8Id?: string | null,
  colors?: Record<string, string>,
) {
  const src = dataSource || (fallbackSyncroId ? "SYNCRO" : fallbackPax8Id ? "PAX8" : "MANUAL")
  if (src === "MANUAL") return null
  const color = colors?.[src] ?? SOURCE_DEFAULTS[src] ?? "var(--muted)"
  const label = SOURCE_LABELS[src] ?? src
  return <SourceStamp sourceKey={src} color={color} label={label} />
}

// Derived support chip for any vendor-linked record (license/app/etc.) — the
// linked Vendor's phone/portal surfaced here so techs don't re-paste it into
// notes. Renders nothing when the vendor has no support info.
function vendorSupportChip(vendor?: { supportPhone?: string | null; supportEmail?: string | null; portalUrl?: string | null } | null) {
  if (!vendor) return null
  const { supportPhone, supportEmail, portalUrl } = vendor
  if (!supportPhone && !supportEmail && !portalUrl) return null
  const link = { fontSize: "11px", color: "var(--color-accent)", textDecoration: "none" } as const
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "2px" }} onClick={e => e.stopPropagation()}>
      {supportPhone && <a href={`tel:${supportPhone}`} style={link}>☎ {supportPhone}</a>}
      {supportEmail && <a href={`mailto:${supportEmail}`} style={link}>✉ {supportEmail}</a>}
      {portalUrl && <a href={portalUrl} target="_blank" rel="noopener noreferrer" style={link}>↗ portal</a>}
    </div>
  )
}

// ── Asset list: IP helpers ─────────────────────────────────────────────
// Primary IP first (asset.ipAddress, else the primary interface), then the
// rest of the interface IPs, de-duplicated. URLs are never IPs (the ITFlow
// import once put asset_uri in ipAddress) so they are filtered out.
function assetIps(a: Asset): string[] {
  const looksLikeUrl = (v: string) => /^[a-z]+:\/\//i.test(v)
  const out: string[] = []
  const push = (v: string | null | undefined) => {
    const t = (v ?? "").trim()
    if (t && !looksLikeUrl(t) && !out.includes(t)) out.push(t)
  }
  push(a.ipAddress)
  for (const i of a.interfaces ?? []) push(i.ipAddress)
  return out
}

// Numeric sort key: IPv4 → zero-padded octets so 10.0.0.9 < 10.0.0.10;
// IPv6/other sort after IPv4; empty sorts last.
function ipSortKey(ip: string | undefined): string {
  if (!ip) return "~"
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (m) return "0" + m.slice(1).map(o => o.padStart(3, "0")).join(".")
  return "1" + ip.toLowerCase()
}

function IpCell({ ips }: { ips: string[] }) {
  const [copied, setCopied] = useState(false)
  if (ips.length === 0) return <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>—</div>
  const [primary, ...rest] = ips
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try { await navigator.clipboard.writeText(primary); setCopied(true); setTimeout(() => setCopied(false), 1200) } catch {}
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "4px", minWidth: 0 }}>
      <span style={{ fontSize: "13px", fontFamily: "monospace", fontVariantNumeric: "tabular-nums", color: "var(--color-text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={ips.join("\n")}>
        {primary}
      </span>
      {rest.length > 0 && (
        <span title={rest.join("\n")} style={{ fontSize: "11px", color: "var(--color-text-muted)", whiteSpace: "nowrap" }}>+{rest.length}</span>
      )}
      <button
        type="button"
        onClick={copy}
        title={copied ? "Copied" : `Copy ${primary}`}
        aria-label={`Copy IP ${primary}`}
        style={{ fontSize: "11px", lineHeight: 1, padding: "2px 4px", border: "none", background: "none", cursor: "pointer", color: copied ? "var(--ok, #16a34a)" : "var(--color-text-muted)" }}
      >{copied ? "✓" : "⧉"}</button>
    </div>
  )
}

type AssetSortKey = "name" | "ip" | "makeModel" | "serial" | "user" | "status"

export default function ClientDetailPage() {
  const { id } = useParams()
  const router = useRouter()
  const { data: session } = useSession()
  const isAdmin = (session?.user as any)?.role === "ADMIN"
  const [client, setClient] = useState<Client | null>(null)
  const [completeness, setCompleteness] = useState<{
    score: number
    checks: { label: string; met: boolean; weight: number }[]
    gaps: string[]
  } | null>(null)
  const [completenessOpen, setCompletenessOpen] = useState(false)
  const [tabCounts, setTabCounts] = useState<Record<string, number>>({})
  // Breeze network discovery — gear Breeze sees at the site that isn't documented yet
  const [discovered, setDiscovered] = useState<any[]>([])
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [scopedSearchOpen, setScopedSearchOpen] = useState(false)
  const [assets, setAssets] = useState<Asset[]>([])
  const [loadingClient, setLoadingClient] = useState(true)
  const [sourceColors, setSourceColors] = useState<Record<string, string>>(SOURCE_DEFAULTS)
  const [loadingAssets, setLoadingAssets] = useState(false)
  // The active section lives in the URL (?tab=, ?sub=) so the context sidebar,
  // deep links, search results and the back button all drive it. In-page
  // calls to setActiveTab push the URL; URL changes flow back into state.
  const searchParams = useSearchParams()
  const urlTab = searchParams.get("tab")
  const [activeTab, setActiveTabState] = useState(() => (urlTab && tabs.includes(urlTab) ? urlTab : "Dashboard"))
  useEffect(() => {
    const t = urlTab && tabs.includes(urlTab) ? urlTab : "Dashboard"
    setActiveTabState(t)
    window.scrollTo?.({ top: 0 })
  }, [urlTab])
  function setActiveTab(tab: string) {
    setActiveTabState(tab)
    const sp = new URLSearchParams(window.location.search)
    sp.set("tab", tab)
    ;["new", "cred", "sub", "edit", "doc"].forEach((k) => sp.delete(k))
    router.push(`/clients/${id}?${sp.toString()}`, { scroll: false })
  }
  const [credentials, setCredentials] = useState<any[]>([])
  const [loadingCreds, setLoadingCreds] = useState(false)
  const [showAddCred, setShowAddCred] = useState(false)
  const [credForm, setCredForm] = useState({ label: "", username: "", password: "", totp: "", secureNotes: "", url: "", notes: "", userId: "", expiryDate: "" })
  const [savingCred, setSavingCred] = useState(false)
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({})
  const [revealedTotps, setRevealedTotps] = useState<Record<string, { seed: string; code: string }>>({})
  const [revealedSecureNotes, setRevealedSecureNotes] = useState<Record<string, string>>({})
  const [totpSecondsLeft, setTotpSecondsLeft] = useState<number>(30 - (Math.floor(Date.now() / 1000) % 30))
  const [copiedCreds, setCopiedCreds] = useState<Record<string, string>>({})
  const [expandedCreds, setExpandedCreds] = useState<Record<string, boolean>>({})
  const [highlightCred, setHighlightCred] = useState<string | null>(null)
  const [breachStatus, setBreachStatus] = useState<Record<string, { count: number; checking: boolean }>>({})
  const [editingClient, setEditingClient] = useState(false)
  const [clientForm, setClientForm] = useState({ name: "", type: "BUSINESS", notes: "" })
  const [savingClient, setSavingClient] = useState(false)
  const [editingLocation, setEditingLocation] = useState<string | null>(null)
  const [locationForm, setLocationForm] = useState({ name: "", address: "", city: "", state: "", zip: "", ispName: "", wanIp: "", notes: "" })
  const [showAddLocation, setShowAddLocation] = useState(false)
  const [addLocationForm, setAddLocationForm] = useState({ name: "", address: "", city: "", state: "", zip: "" })
  const [savingLocation, setSavingLocation] = useState(false)
  const [licenses, setLicenses] = useState<any[]>([])
  const [loadingLicenses, setLoadingLicenses] = useState(false)
  const [showAddLicense, setShowAddLicense] = useState(false)
  const [licenseForm, setLicenseForm] = useState({ name: "", vendor: "", vendorId: "", licenseKey: "", seats: "", purchaseDate: "", expiryDate: "", renewalDate: "", cost: "", notes: "", personId: "" })
  const [savingLicense, setSavingLicense] = useState(false)
  const [editingLicense, setEditingLicense] = useState<string | null>(null)
  const [licenseEditForm, setLicenseEditForm] = useState<any>({})
  const [revealedLicenseKeys, setRevealedLicenseKeys] = useState<Record<string, string>>({})
  const [revealingKey, setRevealingKey] = useState<string | null>(null)
  const [vendorsList, setVendorsList] = useState<{ id: string; name: string; portalUrl?: string | null; accountNumber?: string | null }[]>([])
  const [subscriptions, setSubscriptions] = useState<any[]>([])
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(false)
  const [assigningSubUser, setAssigningSubUser] = useState<string | null>(null)
  const [applications, setApplications] = useState<any[]>([])
  const [loadingApps, setLoadingApps] = useState(false)
  const [showAddApp, setShowAddApp] = useState(false)
  const [appForm, setAppForm] = useState({ name: "", vendor: "", version: "", supportUrl: "", notes: "", personId: "", vendorId: "", totalSeats: "", isLob: false, accessType: "", rdpHost: "", rdpPort: "", rdpGateway: "", appUrl: "" })
  const [savingApp, setSavingApp] = useState(false)
  const [editingApp, setEditingApp] = useState<string | null>(null)
  const [appEditForm, setAppEditForm] = useState<any>({})
  const [clientVendors, setClientVendors] = useState<any[]>([])
  const [loadingVendors, setLoadingVendors] = useState(false)
  const [showAddVendor, setShowAddVendor] = useState(false)
  const [selectedVendorId, setSelectedVendorId] = useState("")
  const [expandedVendor, setExpandedVendor] = useState<string | null>(null)
  const [vendorMode, setVendorMode] = useState<"existing" | "new">("existing")
  const [newVendorForm, setNewVendorForm] = useState({ name: "", category: "OTHER", website: "", supportPhone: "", supportEmail: "", supportUrl: "", accountNumber: "", portalUrl: "", notes: "" })
  const [savingVendor, setSavingVendor] = useState(false)
  const [activityEvents, setActivityEvents] = useState<any[]>([])
  const [loadingActivity, setLoadingActivity] = useState(false)
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null)
  const [personSummary, setPersonSummary] = useState<PersonSummary | null>(null)
  const [loadingPersonSummary, setLoadingPersonSummary] = useState(false)
  const [showAddPerson, setShowAddPerson] = useState(false)
  const [savingPerson, setSavingPerson] = useState(false)
  const [personForm, setPersonForm] = useState({ name: "", email: "", phone: "", mobile: "", jobTitle: "", m365Upn: "", role: "", notes: "", isPrimary: false, isBilling: false, isEscalation: false })
  const [assetTypes, setAssetTypes] = useState<AssetType[]>([])
  const [assetSearch, setAssetSearch] = useState("")
  const [assetSort, setAssetSort] = useState<{ key: AssetSortKey; dir: 1 | -1 }>({ key: "name", dir: 1 })
  const [assetStatusFilter, setAssetStatusFilter] = useState("ALL")
  const [assetSourceFilter, setAssetSourceFilter] = useState("ALL")
  const [assetTypeFilter, setAssetTypeFilter] = useState("ALL")
  const [credSearch, setCredSearch] = useState("")
  const [licenseSearch, setLicenseSearch] = useState("")
  const [subSearch, setSubSearch] = useState("")
  const [appSearch, setAppSearch] = useState("")
  const [vendorSearch, setVendorSearch] = useState("")
  const [websiteSearch, setWebsiteSearch] = useState("")
  const [showAddAsset, setShowAddAsset] = useState(false)
  const [assetForm, setAssetForm] = useState<Record<string, any>>({ locationId: "", assetTypeId: "", name: "", friendlyName: "", make: "", model: "", serial: "", assetTag: "", ipAddress: "", macAddress: "", vlan: "", switchPort: "", managementUrl: "", splashtopUrl: "", driverUrl: "", rdpEnabled: false, rdpHost: "", rdpPort: "", vncEnabled: false, vncHost: "", vncPort: "", firmwareVersion: "", portCount: "", os: "", ram: "", cpu: "", storageCapacity: "", purchaseDate: "", warrantyExpiry: "", room: "", personId: "", purchaseVendorId: "", notes: "", customFields: {} })
  const [savingAsset, setSavingAsset] = useState(false)
  // Photos staged on the New-asset form; uploaded as attachments once the asset exists.
  const [assetPhotos, setAssetPhotos] = useState<File[]>([])
  const [assetPhotoErr, setAssetPhotoErr] = useState<string | null>(null)
  const assetCameraRef = useRef<HTMLInputElement>(null)
  const assetPhotoPickRef = useRef<HTMLInputElement>(null)
  const [editingAsset, setEditingAsset] = useState<string | null>(null)
  const [assetEditForm, setAssetEditForm] = useState<any>({})
  const [savingAssetEdit, setSavingAssetEdit] = useState(false)
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null)
  const [personEditForm, setPersonEditForm] = useState<any>({})
  const [savingPersonEdit, setSavingPersonEdit] = useState(false)
  const [websites, setWebsites] = useState<any[]>([])
  const [loadingWebsites, setLoadingWebsites] = useState(false)
  const [showAddWebsite, setShowAddWebsite] = useState(false)
  const [websiteForm, setWebsiteForm] = useState({ domain: "", label: "", registrar: "", registrarVendorId: "", registrarUrl: "", accountNumber: "", credentialId: "", autoRenew: false, uptimeEnabled: false, notes: "" })
  const [editingWebsite, setEditingWebsite] = useState<string | null>(null)
  const [websiteEditForm, setWebsiteEditForm] = useState<any>({})
  const [savingWebsite, setSavingWebsite] = useState(false)
  const [checkingWebsite, setCheckingWebsite] = useState<string | null>(null)
  const [expandedDns, setExpandedDns] = useState<Record<string, boolean>>({})
  const [domainThreshold, setDomainThreshold] = useState(30)
  const [networkDevices, setNetworkDevices] = useState<any[]>([])
  const [loadingNetwork, setLoadingNetwork] = useState(false)
  // NetworkDevice is integration-sync / legacy only — network gear is documented
  // as an Asset (category NETWORK_GEAR/WIRELESS). The standalone "add device"
  // create path was retired 2026-05-29 to stop documenting the same box twice.
  const [editingDevice, setEditingDevice] = useState<string | null>(null)
  const [deviceEditForm, setDeviceEditForm] = useState<any>({})
  const [vlans, setVlans] = useState<any[]>([])
  const [switchPanelDevice, setSwitchPanelDevice] = useState<{ id: string; name: string } | null>(null)
  const [switchPanelAsset, setSwitchPanelAsset] = useState<{ id: string; name: string } | null>(null)
  const [clientDocs, setClientDocs] = useState<any[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [clientRunbooks, setClientRunbooks] = useState<any[]>([])
  const [loadingRunbooks, setLoadingRunbooks] = useState(false)
  type NetSub = "ipam" | "circuits" | "racks" | "shares" | "wireless" | "ptp" | "diagram"
  const urlSub = searchParams.get("sub")
  const isNetSub = (v: string | null): v is NetSub => !!v && NETWORK_SUBS.some((x) => x.sub === v)
  const [networkSubTab, setNetworkSubTabState] = useState<NetSub>(() => (isNetSub(urlSub) ? urlSub : "ipam"))
  useEffect(() => { if (isNetSub(urlSub)) setNetworkSubTabState(urlSub) }, [urlSub])
  function setNetworkSubTab(sub: NetSub) {
    setNetworkSubTabState(sub)
    const sp = new URLSearchParams(window.location.search)
    sp.set("tab", "Network"); sp.set("sub", sub)
    router.replace(`/clients/${id}?${sp.toString()}`, { scroll: false })
  }
  const [ptpLinks, setPtpLinks] = useState<any[]>([])
  const [loadingPtp, setLoadingPtp] = useState(false)
  const [subnets, setSubnets] = useState<any[]>([])
  const [loadingSubnets, setLoadingSubnets] = useState(false)
  const [racks, setRacks] = useState<any[]>([])
  const [loadingRacks, setLoadingRacks] = useState(false)
  const [adDomains, setAdDomains] = useState<any[]>([])
  const [clientShares, setClientShares] = useState<any[]>([])
  const [loadingShares, setLoadingShares] = useState(false)
  const [vpnGateways, setVpnGateways] = useState<any[]>([])
  const [loadingVpn, setLoadingVpn] = useState(false)
  const [vpnVendors, setVpnVendors] = useState<any[]>([])
  const [vpnStaffUsers, setVpnStaffUsers] = useState<any[]>([])
  const [vpnCredentials, setVpnCredentials] = useState<any[]>([])
  const [phoneSystems, setPhoneSystems] = useState<any[]>([])
  const [loadingPhone, setLoadingPhone] = useState(false)
  const [phoneCredentials, setPhoneCredentials] = useState<any[]>([])
  const [cameraSystems, setCameraSystems] = useState<any[]>([])
  const [loadingCameras, setLoadingCameras] = useState(false)
  const [wifiControllers, setWifiControllers] = useState<any[]>([])
  const [loadingWifi, setLoadingWifi] = useState(false)
  const [dashboardData, setDashboardData] = useState<{ favoritedAssets: any[]; favoritedCredentials: any[] } | null>(null)
  const [loadingDashboard, setLoadingDashboard] = useState(false)
  const [dashRevealedPasswords, setDashRevealedPasswords] = useState<Record<string, string>>({})
  const [dashRevealedTotps, setDashRevealedTotps] = useState<Record<string, { seed: string; code: string }>>({})
  const [showArchivedDevices, setShowArchivedDevices] = useState(false)
  const [showArchivedLicenses, setShowArchivedLicenses] = useState(false)
  const [expandedAssetHistory, setExpandedAssetHistory] = useState<Record<string, any[] | null>>({})
  const [loadingAssetHistory, setLoadingAssetHistory] = useState<Record<string, boolean>>({})
  const [editingCredId, setEditingCredId] = useState<string | null>(null)
  const [credEditForm, setCredEditForm] = useState<any>({})
  const [savingCredEdit, setSavingCredEdit] = useState(false)
  const [rotateConfirmCred, setRotateConfirmCred] = useState<any>(null)
  const [markingRotated, setMarkingRotated] = useState(false)
  const [expandedCredHistory, setExpandedCredHistory] = useState<Record<string, any[] | null>>({})
  const [loadingCredHistory, setLoadingCredHistory] = useState<Record<string, boolean>>({})

  const boundSourceTag = (ds?: string | null, si?: string | null, pi?: string | null) =>
    sourceTag(ds, si, pi, sourceColors)

  const newParam = searchParams.get("new")
  useEffect(() => {
    if (typeof window === "undefined") return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get("new") !== "1") return
    switch (activeTab) {
      case "Credentials": setShowAddCred(true); break
      case "Licenses":    setShowAddLicense(true); break
      case "Locations":   setShowAddLocation(true); break
      case "Applications": setShowAddApp(true); break
      case "Vendors":     setShowAddVendor(true); break
      case "People":      setShowAddPerson(true); break
      case "Assets":      setShowAddAsset(true); break
      case "Domains":     setShowAddWebsite(true); break
      case "Network":     setShowAddAsset(true); break  // network gear is documented as an Asset
      case "SOPs":        router.push(`/runbooks/new?clientId=${id}`); break
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, newParam])

  // Honor the ?edit=<assetId> deep-link (the asset detail page's Edit button):
  // force the Assets tab and open that asset's edit form once it has loaded.
  // Runs once, after assets are fetched, so it survives the tab switch + load.
  const appliedAssetEditParam = useRef(false)
  useEffect(() => {
    if (typeof window === "undefined" || appliedAssetEditParam.current) return
    const editId = new URLSearchParams(window.location.search).get("edit")
    if (!editId) return
    if (activeTab !== "Assets") { setActiveTabState("Assets"); return }  // keep ?edit= in the URL
    const asset = assets.find(a => a.id === editId)
    if (!asset) return            // assets still loading — re-runs when `assets` populates
    appliedAssetEditParam.current = true
    openAssetEdit(asset)
  }, [assets, activeTab])

  // ?cred=<id> (search results, Overview, TicketHub panel): open that row,
  // scroll to it and flash it once the list has loaded.
  const credParam = searchParams.get("cred")
  useEffect(() => {
    if (!credParam || activeTab !== "Credentials" || !credentials.some((c: any) => c.id === credParam)) return
    setExpandedCreds((e) => ({ ...e, [credParam]: true }))
    setHighlightCred(credParam)
    const t = setTimeout(() => document.getElementById(`cred-${credParam}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60)
    const t2 = setTimeout(() => setHighlightCred(null), 2600)
    return () => { clearTimeout(t); clearTimeout(t2) }
  }, [credParam, activeTab, credentials])

  // "/" on a client page opens the client-scoped search modal. Respects
  // input focus so typing "/" in a text field doesn't hijack it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/") return
      const target = e.target as HTMLElement | null
      const typing = target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      if (typing) return
      e.preventDefault()
      setScopedSearchOpen(true)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  useEffect(() => {
    if (id) {
      fetchClient()
      fetch(`/api/clients/${id}/completeness`)
        .then(r => r.ok ? r.json() : null)
        .then(d => d && setCompleteness(d))
        .catch(() => {})
      fetch(`/api/clients/${id}/tab-counts`)
        .then(r => r.ok ? r.json() : null)
        .then(d => d && setTabCounts(d))
        .catch(() => {})
    }
    fetch("/api/settings/source-colors")
      .then(r => r.json())
      .then(d => setSourceColors(d))
      .catch(() => {})
  }, [id])

  useEffect(() => {
    if (activeTab === "Assets" && assets.length === 0) { fetchAssets(); if (assetTypes.length === 0) fetchAssetTypes(); if (vendorsList.length === 0) fetchVendorsList(); fetchDiscovered() }
    if (activeTab === "Credentials" && credentials.length === 0) fetchCredentials()
    if (activeTab === "Licenses" && licenses.length === 0) { fetchLicenses(); if (vendorsList.length === 0) fetchVendorsList(); if (assets.length === 0) fetchAssets() }
    if (activeTab === "Subscriptions" && subscriptions.length === 0) fetchSubscriptions()
    if (activeTab === "Applications" && applications.length === 0) fetchApplications()
    if (activeTab === "Vendors" && clientVendors.length === 0) { fetchClientVendors(); if (vendorsList.length === 0) fetchVendorsList() }
    if (activeTab === "Domains" && websites.length === 0) { fetchWebsites(); fetchDomainThreshold(); if (vendorsList.length === 0) fetchVendorsList(); if (credentials.length === 0) fetchCredentials() }
    if (activeTab === "Network" && networkDevices.length === 0) { fetchNetworkDevices(); if (vlans.length === 0) fetchVlans() }
    if (activeTab === "Remote Access") {
      if (vpnGateways.length === 0) fetchVpn()
      if (assets.length === 0) fetchAssets()
      if (networkDevices.length === 0) fetchNetworkDevices()
    }
    if (activeTab === "Phone System") {
      if (phoneSystems.length === 0) fetchPhoneSystems()
      if (assets.length === 0) fetchAssets()
    }
    if (activeTab === "Cameras") {
      if (cameraSystems.length === 0) fetchCameraSystems()
      if (assets.length === 0) fetchAssets()
    }
    if (activeTab === "Documents" && clientDocs.length === 0) fetchClientDocs()
    if (activeTab === "SOPs" && clientRunbooks.length === 0) fetchClientRunbooks()
    if (activeTab === "Audit Trail" && activityEvents.length === 0) fetchActivity()
  }, [activeTab])

  useEffect(() => {
    if (activeTab !== "Network") return
    if (networkSubTab === "ipam" && subnets.length === 0) fetchSubnets()
    if (networkSubTab === "circuits") {
      if (subnets.length === 0) fetchSubnets()
      if (assets.length === 0) fetchAssets()
    }
    if (networkSubTab === "racks" && racks.length === 0) { fetchRacks(); if (networkDevices.length === 0) fetchNetworkDevices(); if (assets.length === 0) fetchAssets() }
    if (networkSubTab === "shares") {
      if (adDomains.length === 0 && clientShares.length === 0) fetchShares()
      if (assets.length === 0) fetchAssets()
    }
    if (networkSubTab === "wireless") {
      if (wifiControllers.length === 0) fetchWifi()
      if (subnets.length === 0) fetchSubnets()
      if (assets.length === 0) fetchAssets()
    }
    if (networkSubTab === "ptp" && ptpLinks.length === 0) fetchPtp()
  }, [networkSubTab, activeTab])

  // TOTP countdown — ticks every second, refreshes codes at the 30s boundary
  useEffect(() => {
    const tick = () => {
      const now = Math.floor(Date.now() / 1000)
      const secs = 30 - (now % 30)
      setTotpSecondsLeft(secs)
      // At the boundary, regenerate all currently-revealed codes
      if (secs === 30) {
        const refreshCodes = async (
          revealed: Record<string, { seed: string; code: string }>,
          setter: React.Dispatch<React.SetStateAction<Record<string, { seed: string; code: string }>>>
        ) => {
          const ids = Object.keys(revealed)
          if (ids.length === 0) return
          const updated: Record<string, { seed: string; code: string }> = {}
          await Promise.all(ids.map(async id => {
            try {
              const r = await fetch(`/api/credentials/${id}/reveal?refresh=1`)
              if (r.ok) {
                const d = await r.json()
                updated[id] = { seed: d.totp ?? revealed[id].seed, code: d.totpCode ?? "------" }
              } else {
                updated[id] = revealed[id]
              }
            } catch { updated[id] = revealed[id] }
          }))
          setter(prev => ({ ...prev, ...updated }))
        }
        setRevealedTotps(prev => { refreshCodes(prev, setRevealedTotps); return prev })
        setDashRevealedTotps(prev => { refreshCodes(prev, setDashRevealedTotps); return prev })
      }
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  async function fetchClient() {
    try {
      const res = await fetch("/api/clients/" + id)
      if (!res.ok) { router.push("/clients"); return }
      const c = await res.json()
      setClient(c)
      pushRecent({ type: "client", id: c.id, title: c.name, href: `/clients/${c.id}`, clientId: c.id, clientName: c.name })
    } catch { router.push("/clients") }
    finally { setLoadingClient(false) }
  }

  async function fetchDashboard() {
    setLoadingDashboard(true)
    try {
      const res = await fetch(`/api/clients/${id}/dashboard`)
      if (res.ok) setDashboardData(await res.json())
    } finally { setLoadingDashboard(false) }
  }

  async function toggleAssetFavorite(assetId: string, current: boolean) {
    await fetch(`/api/assets/${assetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite: !current }),
    })
    setAssets(prev => prev.map(a => a.id === assetId ? { ...a, isFavorite: !current } : a))
    // Refresh dashboard data
    setDashboardData(null)
    if (activeTab === "Dashboard") fetchDashboard()
  }

  async function toggleCredFavorite(credId: string, current: boolean) {
    await fetch(`/api/credentials/${credId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite: !current }),
    })
    setCredentials(prev => prev.map(c => c.id === credId ? { ...c, isFavorite: !current } : c))
    setDashboardData(null)
    if (activeTab === "Dashboard") fetchDashboard()
  }

  async function toggleCredAllowTechReveal(credId: string, current: boolean) {
    const res = await fetch(`/api/credentials/${credId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowTechReveal: !current }),
    })
    if (res.ok) {
      setCredentials(prev => prev.map(c => c.id === credId ? { ...c, allowTechReveal: !current } : c))
    }
  }

  async function rotateViaGraph(credId: string, upn: string) {
    if (!confirm(`Rotate the password for ${upn} via Microsoft Graph?\n\nThis writes a new strong password to Entra and stores it encrypted in DocHub. The user will NOT be prompted to change it on next sign-in.`)) return
    const res = await fetch(`/api/credentials/${credId}/rotate`, { method: "POST" })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      alert("Password rotated. Reveal the credential to copy the new value.")
      setCredentials(prev => prev.map(c => c.id === credId ? { ...c, lastRotated: data.lastRotated } : c))
    } else {
      alert(`Rotation failed: ${data.error ?? res.status}\n${data.detail ?? ""}`)
    }
  }

  async function markCredRotated(credId: string) {
    setMarkingRotated(true)
    try {
      const res = await fetch(`/api/credentials/${credId}/mark-rotated`, { method: "POST" })
      if (res.ok) {
        const updated = await res.json()
        setCredentials(prev => prev.map(c => c.id === credId ? { ...c, ...updated } : c))
        setExpandedCredHistory(h => { const n = { ...h }; delete n[credId]; return n })
        setRotateConfirmCred(null)
      }
    } catch {}
    finally { setMarkingRotated(false) }
  }

  async function snoozeCredRotation(credId: string, days: number) {
    try {
      const res = await fetch(`/api/credentials/${credId}/rotation`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snoozeDays: days }),
      })
      if (res.ok) {
        const updated = await res.json()
        setCredentials(prev => prev.map(c => c.id === credId ? { ...c, ...updated } : c))
      }
    } catch {}
  }

  async function revealDashPassword(credId: string) {
    try {
      const res = await fetch(`/api/credentials/${credId}/reveal`)
      if (res.ok) {
        const { password } = await res.json()
        setDashRevealedPasswords(p => ({ ...p, [credId]: password }))
      }
    } catch {}
  }

  async function revealDashTotp(credId: string) {
    try {
      const res = await fetch(`/api/credentials/${credId}/reveal`)
      if (res.ok) {
        const data = await res.json()
        if (data.totp) setDashRevealedTotps(t => ({ ...t, [credId]: { seed: data.totp, code: data.totpCode ?? "------" } }))
      }
    } catch {}
  }

  async function saveClient() {
    setSavingClient(true)
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clientForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setClient(c => c ? { ...c, name: updated.name, type: updated.type, notes: updated.notes } : c)
        setEditingClient(false)
      }
    } catch {}
    finally { setSavingClient(false) }
  }

  async function saveLocation(locationId: string) {
    setSavingLocation(true)
    try {
      const res = await fetch(`/api/locations/${locationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(locationForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setClient(c => c ? { ...c, locations: c.locations.map(l => l.id === locationId ? { ...l, ...updated } : l) } : c)
        setEditingLocation(null)
      }
    } catch {}
    finally { setSavingLocation(false) }
  }

  async function addLocation() {
    setSavingLocation(true)
    try {
      const res = await fetch(`/api/clients/${id}/locations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addLocationForm),
      })
      if (res.ok) {
        const newLoc = await res.json()
        setClient(c => c ? { ...c, locations: [...c.locations, newLoc] } : c)
        setAddLocationForm({ name: "", address: "", city: "", state: "", zip: "" })
        setShowAddLocation(false)
      }
    } catch {}
    finally { setSavingLocation(false) }
  }

  async function fetchCredentials() {
    setLoadingCreds(true)
    try {
      const res = await fetch(`/api/clients/${id}/credentials`)
      setCredentials(await res.json())
    } catch {}
    finally { setLoadingCreds(false) }
  }

  function flashCopied(credId: string, field: string) {
    setCopiedCreds(p => ({ ...p, [credId]: field }))
    setTimeout(() => setCopiedCreds(p => { const n = { ...p }; delete n[credId]; return n }), 1500)
  }

  async function copyPassword(credId: string) {
    try {
      if (revealedPasswords[credId]) {
        await navigator.clipboard.writeText(revealedPasswords[credId])
      } else {
        const res = await fetch(`/api/credentials/${credId}/reveal`)
        const data = await res.json()
        await navigator.clipboard.writeText(data.password)
      }
      flashCopied(credId, "password")
    } catch {}
  }

  async function copyTotpCode(credId: string) {
    try {
      let code: string
      if (revealedTotps[credId]) {
        code = revealedTotps[credId].code
      } else {
        const res = await fetch(`/api/credentials/${credId}/reveal`)
        const data = await res.json()
        code = data.totpCode ?? ""
      }
      if (code) await navigator.clipboard.writeText(code)
      flashCopied(credId, "totp")
    } catch {}
  }

  async function revealPassword(credId: string) {
    if (revealedPasswords[credId]) {
      setRevealedPasswords(p => { const n = {...p}; delete n[credId]; return n })
      return
    }
    try {
      const res = await fetch(`/api/credentials/${credId}/reveal`)
      const data = await res.json()
      setRevealedPasswords(p => ({ ...p, [credId]: data.password }))
    } catch {}
  }

  async function revealTotp(credId: string) {
    if (revealedTotps[credId]) {
      setRevealedTotps(t => { const n = { ...t }; delete n[credId]; return n })
      return
    }
    try {
      const res = await fetch(`/api/credentials/${credId}/reveal`)
      const data = await res.json()
      if (data.totp) setRevealedTotps(t => ({ ...t, [credId]: { seed: data.totp, code: data.totpCode ?? "------" } }))
    } catch {}
  }

  async function revealSecureNotes(credId: string) {
    if (revealedSecureNotes[credId]) {
      setRevealedSecureNotes(n => { const next = { ...n }; delete next[credId]; return next })
      return
    }
    try {
      const res = await fetch(`/api/credentials/${credId}/reveal`)
      const data = await res.json()
      if (data.secureNotes) setRevealedSecureNotes(n => ({ ...n, [credId]: data.secureNotes }))
    } catch {}
  }

  async function saveCred() {
    if (!credForm.label.trim() || !credForm.password.trim()) return
    setSavingCred(true)
    try {
      const res = await fetch(`/api/clients/${id}/credentials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credForm),
      })
      if (res.ok) {
        const newCred = await res.json()
        setCredentials(c => [...c, newCred])
        setCredForm({ label: "", username: "", password: "", totp: "", secureNotes: "", url: "", notes: "", userId: "", expiryDate: "" })
        setShowAddCred(false)
      }
    } catch {}
    finally { setSavingCred(false) }
  }

  async function deleteCred(credId: string) {
    if (!confirm("Retire this credential?")) return
    try {
      await fetch(`/api/credentials/${credId}`, { method: "DELETE" })
      setCredentials(c => c.filter(x => x.id !== credId))
    } catch {}
  }

  async function updateCred(credId: string) {
    setSavingCredEdit(true)
    try {
      const res = await fetch(`/api/credentials/${credId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credEditForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setCredentials(c => c.map(x => x.id === credId ? { ...x, ...updated } : x))
        // Persist rotation-policy edits (interval / exempt) via the dedicated
        // rotation subroute — the main PATCH doesn't own these fields.
        const rotBody: Record<string, unknown> = {}
        const rawInterval = credEditForm.rotationIntervalDays
        rotBody.intervalDays = (rawInterval === "" || rawInterval == null) ? null : rawInterval
        if (isAdmin) rotBody.exempt = !!credEditForm.rotationExempt
        try {
          const rotRes = await fetch(`/api/credentials/${credId}/rotation`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(rotBody),
          })
          if (rotRes.ok) {
            const rotUpdated = await rotRes.json()
            setCredentials(c => c.map(x => x.id === credId ? { ...x, ...rotUpdated } : x))
          }
        } catch {}
        setEditingCredId(null)
        // Invalidate cached history so it refreshes next time
        setExpandedCredHistory(h => { const n = { ...h }; delete n[credId]; return n })
      }
    } catch {}
    finally { setSavingCredEdit(false) }
  }

  async function checkBreach(credId: string) {
    setBreachStatus(s => ({ ...s, [credId]: { count: -1, checking: true } }))
    try {
      const res = await fetch(`/api/credentials/${credId}/check-breach`)
      const data = await res.json()
      setBreachStatus(s => ({ ...s, [credId]: { count: data.count ?? -1, checking: false } }))
    } catch {
      setBreachStatus(s => ({ ...s, [credId]: { count: -1, checking: false } }))
    }
  }

  async function toggleCredHistory(credId: string) {
    if (credId in expandedCredHistory) {
      setExpandedCredHistory(h => { const n = { ...h }; delete n[credId]; return n })
      return
    }
    setLoadingCredHistory(h => ({ ...h, [credId]: true }))
    try {
      const res = await fetch(`/api/credentials/${credId}/history`)
      const data = await res.json()
      setExpandedCredHistory(h => ({ ...h, [credId]: Array.isArray(data) ? data : [] }))
    } catch {
      setExpandedCredHistory(h => ({ ...h, [credId]: [] }))
    } finally {
      setLoadingCredHistory(h => ({ ...h, [credId]: false }))
    }
  }

  async function fetchLicenses(includeInactive = false) {
    setLoadingLicenses(true)
    try {
      const res = await fetch(`/api/clients/${id}/licenses${includeInactive ? "?includeInactive=true" : ""}`)
      const all = await res.json()
      setLicenses(Array.isArray(all) ? all.filter((l: any) => l.dataSource !== "PAX8") : all)
    } catch {}
    finally { setLoadingLicenses(false) }
  }

  async function fetchSubscriptions() {
    setLoadingSubscriptions(true)
    try {
      const res = await fetch(`/api/clients/${id}/licenses`)
      const all = await res.json()
      setSubscriptions(Array.isArray(all) ? all.filter((l: any) => l.dataSource === "PAX8") : [])
    } catch {}
    finally { setLoadingSubscriptions(false) }
  }

  async function assignSubUser(licenseId: string, userId: string) {
    setAssigningSubUser(licenseId)
    try {
      const res = await fetch(`/api/clients/${id}/licenses/${licenseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId: userId || null }),
      })
      if (res.ok) {
        const updated = await res.json()
        setSubscriptions(s => s.map(x => x.id === licenseId ? updated : x))
      }
    } catch {}
    finally { setAssigningSubUser(null) }
  }

  async function fetchVendorsList() {
    try {
      const res = await fetch("/api/vendors")
      const data = await res.json()
      setVendorsList(data.map((v: any) => ({ id: v.id, name: v.name, portalUrl: v.portalUrl ?? null, accountNumber: v.accountNumber ?? null })))
    } catch {}
  }

  async function fetchClientVendors() {
    setLoadingVendors(true)
    try {
      const res = await fetch(`/api/clients/${id}/vendors`)
      if (res.ok) setClientVendors(await res.json())
    } catch {} finally { setLoadingVendors(false) }
  }

  async function addClientVendor() {
    if (!selectedVendorId) return
    const res = await fetch(`/api/clients/${id}/vendors`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendorId: selectedVendorId }),
    })
    if (res.ok) { fetchClientVendors(); setSelectedVendorId(""); setShowAddVendor(false) }
  }

  async function removeClientVendor(vendorId: string) {
    if (!confirm("Remove this vendor from this client?")) return
    const res = await fetch(`/api/clients/${id}/vendors`, {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendorId }),
    })
    if (res.ok) setClientVendors(prev => prev.filter(v => v.id !== vendorId))
  }

  async function createAndAssociateVendor() {
    if (!newVendorForm.name.trim()) return
    setSavingVendor(true)
    try {
      const res = await fetch("/api/vendors", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newVendorForm),
      })
      if (!res.ok) { alert("Failed to create vendor"); return }
      const vendor = await res.json()
      await fetch(`/api/clients/${id}/vendors`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorId: vendor.id }),
      })
      fetchClientVendors()
      fetchVendorsList()
      setNewVendorForm({ name: "", category: "OTHER", website: "", supportPhone: "", supportEmail: "", supportUrl: "", accountNumber: "", portalUrl: "", notes: "" })
      setShowAddVendor(false)
      setVendorMode("existing")
    } finally { setSavingVendor(false) }
  }

  async function revealLicenseKey(licenseId: string) {
    if (revealedLicenseKeys[licenseId] !== undefined) {
      setRevealedLicenseKeys(r => { const n = { ...r }; delete n[licenseId]; return n })
      return
    }
    setRevealingKey(licenseId)
    try {
      const res = await fetch(`/api/clients/${id}/licenses/${licenseId}/reveal`)
      const data = await res.json()
      setRevealedLicenseKeys(r => ({ ...r, [licenseId]: data.key ?? "" }))
    } catch {}
    finally { setRevealingKey(null) }
  }

  async function fetchNetworkDevices(includeInactive = false) {
    setLoadingNetwork(true)
    try {
      const res = await fetch(`/api/clients/${id}/network${includeInactive ? "?includeInactive=true" : ""}`)
      setNetworkDevices(await res.json())
    } catch {}
    finally { setLoadingNetwork(false) }
  }

  async function fetchVlans() {
    try {
      const res = await fetch(`/api/clients/${id}/vlans`)
      if (res.ok) setVlans(await res.json())
    } catch {}
  }


  async function updateNetworkDevice(deviceId: string) {
    try {
      const res = await fetch(`/api/clients/${id}/network/${deviceId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...deviceEditForm, portCount: deviceEditForm.portCount !== undefined ? (deviceEditForm.portCount ? Number(deviceEditForm.portCount) : null) : undefined }),
      })
      if (res.ok) {
        const updated = await res.json()
        setNetworkDevices(n => n.map(x => x.id === deviceId ? updated : x))
        setEditingDevice(null)
      }
    } catch {}
  }

  async function deleteNetworkDevice(deviceId: string) {
    if (!confirm("Archive this device? It will be hidden but not deleted.")) return
    try {
      await fetch(`/api/clients/${id}/network/${deviceId}`, { method: "DELETE" })
      if (showArchivedDevices) {
        setNetworkDevices(n => n.map(x => x.id === deviceId ? { ...x, isActive: false } : x))
      } else {
        setNetworkDevices(n => n.filter(x => x.id !== deviceId))
      }
    } catch {}
  }

  async function restoreNetworkDevice(deviceId: string) {
    try {
      await fetch(`/api/clients/${id}/network/${deviceId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: true }) })
      setNetworkDevices(n => n.map(x => x.id === deviceId ? { ...x, isActive: true } : x))
    } catch {}
  }

  async function toggleAssetHistory(assetId: string) {
    if (expandedAssetHistory[assetId] !== undefined) {
      setExpandedAssetHistory(h => { const n = { ...h }; delete n[assetId]; return n })
      return
    }
    setLoadingAssetHistory(l => ({ ...l, [assetId]: true }))
    try {
      const res = await fetch(`/api/assets/${assetId}/history`)
      const data = await res.json()
      setExpandedAssetHistory(h => ({ ...h, [assetId]: Array.isArray(data) ? data : [] }))
    } catch {
      setExpandedAssetHistory(h => ({ ...h, [assetId]: [] }))
    } finally {
      setLoadingAssetHistory(l => ({ ...l, [assetId]: false }))
    }
  }

  async function fetchClientDocs() {
    setLoadingDocs(true)
    try {
      const res = await fetch(`/api/clients/${id}/documents`)
      setClientDocs(await res.json())
    } catch {}
    finally { setLoadingDocs(false) }
  }

  async function fetchClientRunbooks() {
    setLoadingRunbooks(true)
    try {
      const res = await fetch(`/api/clients/${id}/runbooks`)
      setClientRunbooks(await res.json())
    } catch {}
    finally { setLoadingRunbooks(false) }
  }

  async function fetchSubnets() {
    setLoadingSubnets(true)
    try {
      const res = await fetch(`/api/clients/${id}/subnets`)
      setSubnets(await res.json())
    } catch {}
    finally { setLoadingSubnets(false) }
  }

  async function fetchRacks() {
    setLoadingRacks(true)
    try {
      const res = await fetch(`/api/clients/${id}/racks`)
      setRacks(await res.json())
    } catch {}
    finally { setLoadingRacks(false) }
  }

  async function fetchShares() {
    setLoadingShares(true)
    try {
      const [domainsRes, sharesRes] = await Promise.all([
        fetch(`/api/clients/${id}/ad-domains`),
        fetch(`/api/clients/${id}/shares`),
      ])
      setAdDomains(await domainsRes.json())
      setClientShares(await sharesRes.json())
    } catch {}
    finally { setLoadingShares(false) }
  }

  async function fetchVpn() {
    setLoadingVpn(true)
    try {
      const [gwRes, vendorsRes, staffRes, credsRes] = await Promise.all([
        fetch(`/api/clients/${id}/vpn`),
        fetch(`/api/vendors`),
        fetch(`/api/staff`),
        fetch(`/api/clients/${id}/credentials`),
      ])
      if (gwRes.ok) setVpnGateways(await gwRes.json())
      if (vendorsRes.ok) setVpnVendors(await vendorsRes.json())
      if (staffRes.ok) setVpnStaffUsers(await staffRes.json())
      if (credsRes.ok) {
        const creds = await credsRes.json()
        setVpnCredentials(creds.map((c: any) => ({ id: c.id, label: c.label })))
      }
    } catch {}
    finally { setLoadingVpn(false) }
  }

  async function fetchPhoneSystems() {
    setLoadingPhone(true)
    try {
      const [sysRes, credsRes, vendorsRes] = await Promise.all([
        fetch(`/api/clients/${id}/phone-systems`),
        fetch(`/api/clients/${id}/credentials`),
        fetch(`/api/vendors`),
      ])
      if (sysRes.ok) setPhoneSystems(await sysRes.json())
      if (credsRes.ok) {
        const creds = await credsRes.json()
        setPhoneCredentials(creds.map((c: any) => ({ id: c.id, label: c.label })))
      }
      if (vendorsRes.ok) setVpnVendors(await vendorsRes.json())
    } catch {}
    finally { setLoadingPhone(false) }
  }

  async function fetchCameraSystems() {
    setLoadingCameras(true)
    try {
      const [sysRes, credsRes] = await Promise.all([
        fetch(`/api/clients/${id}/camera-systems`),
        fetch(`/api/clients/${id}/credentials`),
      ])
      if (sysRes.ok) setCameraSystems(await sysRes.json())
      if (credsRes.ok) {
        const creds = await credsRes.json()
        setPhoneCredentials(prev => prev.length ? prev : creds.map((c: any) => ({ id: c.id, label: c.label })))
      }
    } catch {}
    finally { setLoadingCameras(false) }
  }

  async function fetchWifi() {
    setLoadingWifi(true)
    try {
      const [ctrlRes, credsRes] = await Promise.all([
        fetch(`/api/clients/${id}/wifi-controllers`),
        fetch(`/api/clients/${id}/credentials`),
      ])
      if (ctrlRes.ok) setWifiControllers(await ctrlRes.json())
      if (credsRes.ok) {
        const creds = await credsRes.json()
        setPhoneCredentials(prev => prev.length ? prev : creds.map((c: any) => ({ id: c.id, label: c.label })))
      }
    } catch {}
    finally { setLoadingWifi(false) }
  }

  async function fetchPtp() {
    setLoadingPtp(true)
    try {
      const [linksRes, credsRes] = await Promise.all([
        fetch(`/api/clients/${id}/ptp`),
        fetch(`/api/clients/${id}/credentials`),
      ])
      if (linksRes.ok) setPtpLinks(await linksRes.json())
      if (credsRes.ok) {
        const creds = await credsRes.json()
        setPhoneCredentials(prev => prev.length ? prev : creds.map((c: any) => ({ id: c.id, label: c.label })))
      }
    } catch {}
    finally { setLoadingPtp(false) }
  }

  async function fetchApplications() {
    setLoadingApps(true)
    try {
      const res = await fetch(`/api/clients/${id}/applications`)
      setApplications(await res.json())
    } catch {}
    finally { setLoadingApps(false) }
  }

  async function saveLicense() {
    if (!licenseForm.name.trim()) return
    setSavingLicense(true)
    try {
      const res = await fetch(`/api/clients/${id}/licenses`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(licenseForm),
      })
      if (res.ok) {
        const newLicense = await res.json()
        setLicenses(l => [...l, newLicense])
        setLicenseForm({ name: "", vendor: "", vendorId: "", licenseKey: "", seats: "", purchaseDate: "", expiryDate: "", renewalDate: "", cost: "", notes: "", personId: "" })
        setShowAddLicense(false)
      }
    } catch {}
    finally { setSavingLicense(false) }
  }

  async function updateLicense(licenseId: string) {
    try {
      const res = await fetch(`/api/clients/${id}/licenses/${licenseId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(licenseEditForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setLicenses(l => l.map(x => x.id === licenseId ? updated : x))
        setEditingLicense(null)
      }
    } catch {}
  }

  async function deleteLicense(licenseId: string) {
    if (!confirm("Archive this license? It will be hidden but not deleted.")) return
    try {
      await fetch(`/api/clients/${id}/licenses/${licenseId}`, { method: "DELETE" })
      if (showArchivedLicenses) {
        setLicenses(l => l.map(x => x.id === licenseId ? { ...x, isActive: false } : x))
      } else {
        setLicenses(l => l.filter(x => x.id !== licenseId))
      }
    } catch {}
  }

  async function restoreLicense(licenseId: string) {
    try {
      await fetch(`/api/clients/${id}/licenses/${licenseId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: true }) })
      setLicenses(l => l.map(x => x.id === licenseId ? { ...x, isActive: true } : x))
    } catch {}
  }

  async function saveApp() {
    if (!appForm.name.trim()) return
    setSavingApp(true)
    try {
      const res = await fetch(`/api/clients/${id}/applications`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(appForm),
      })
      if (res.ok) {
        const newApp = await res.json()
        setApplications(a => [...a, newApp])
        setAppForm({ name: "", vendor: "", version: "", supportUrl: "", notes: "", personId: "", vendorId: "", totalSeats: "", isLob: false, accessType: "", rdpHost: "", rdpPort: "", rdpGateway: "", appUrl: "" })
        setShowAddApp(false)
      }
    } catch {}
    finally { setSavingApp(false) }
  }

  async function updateApp(appId: string) {
    try {
      const res = await fetch(`/api/clients/${id}/applications/${appId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(appEditForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setApplications(a => a.map(x => x.id === appId ? updated : x))
        setEditingApp(null)
      }
    } catch {}
  }

  async function deleteApp(appId: string) {
    if (!confirm("Remove this application?")) return
    try {
      await fetch(`/api/clients/${id}/applications/${appId}`, { method: "DELETE" })
      setApplications(a => a.filter(x => x.id !== appId))
    } catch {}
  }

  async function fetchActivity() {
    setLoadingActivity(true)
    try {
      const res = await fetch(`/api/clients/${id}/activity`)
      setActivityEvents(await res.json())
    } catch {}
    finally { setLoadingActivity(false) }
  }


  async function togglePin(eventId: string, isPinned: boolean) {
    try {
      const res = await fetch(`/api/clients/${id}/activity/${eventId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned: !isPinned }),
      })
      if (res.ok) {
        const updated = await res.json()
        setActivityEvents(e => e.map(x => x.id === eventId ? updated : x)
          .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()))
      }
    } catch {}
  }

  async function fetchAssets() {
    setLoadingAssets(true)
    try {
      const res = await fetch(`/api/clients/${id}/assets`)
      setAssets(await res.json())
    } catch {}
    finally { setLoadingAssets(false) }
  }

  async function fetchDiscovered() {
    try {
      const res = await fetch(`/api/clients/${id}/discovered`)
      if (res.ok) setDiscovered(await res.json())
    } catch {}
  }

  // Confirm a Breeze-discovered network device into a real, prefilled asset.
  async function promoteDiscovered(deviceId: string) {
    setPromotingId(deviceId)
    try {
      const res = await fetch(`/api/clients/${id}/discovered/promote`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      })
      if (res.ok) {
        const asset = await res.json()
        setAssets(prev => [asset, ...prev])
        setDiscovered(prev => prev.filter(d => d.id !== deviceId))
      } else {
        const e = await res.json().catch(() => ({}))
        alert(e.error || "Failed to confirm device")
      }
    } finally { setPromotingId(null) }
  }

  async function selectPerson(personId: string) {
    if (selectedPersonId === personId) { setSelectedPersonId(null); setPersonSummary(null); return }
    setSelectedPersonId(personId)
    setPersonSummary(null)
    setLoadingPersonSummary(true)
    try {
      const res = await fetch(`/api/clients/${id}/users/${personId}/summary`)
      setPersonSummary(await res.json())
    } catch {}
    finally { setLoadingPersonSummary(false) }
  }

  async function createPerson() {
    if (!personForm.name.trim()) return
    setSavingPerson(true)
    try {
      const res = await fetch(`/api/clients/${id}/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(personForm),
      })
      if (res.ok) {
        const newPerson = await res.json()
        setClient((c: any) => c ? { ...c, people: [...c.people, newPerson] } : c)
        setPersonForm({ name: "", email: "", phone: "", mobile: "", jobTitle: "", m365Upn: "", role: "", notes: "", isPrimary: false, isBilling: false, isEscalation: false })
        setShowAddPerson(false)
      }
    } catch {}
    finally { setSavingPerson(false) }
  }

  async function fetchAssetTypes() {
    try {
      // Use admin seed endpoint which includes templates; fall back to basic endpoint
      const res = await fetch("/api/admin/seed-asset-types")
      if (res.ok) setAssetTypes(await res.json())
    } catch {}
  }

  // Opens the inline asset edit form for a given asset. Shared by the per-row
  // Edit button and the ?edit=<assetId> deep-link from the asset detail page,
  // so the two paths can never drift apart.
  function openAssetEdit(asset: Asset) {
    setEditingAsset(asset.id)
    if (assetTypes.length === 0) fetchAssetTypes()
    setAssetEditForm({ name: asset.name, friendlyName: asset.friendlyName ?? "", make: asset.make ?? "", model: asset.model ?? "", serial: asset.serial ?? "", assetTag: asset.assetTag ?? "", ipAddress: asset.ipAddress ?? "", macAddress: asset.macAddress ?? "", vlan: asset.vlan ?? "", switchPort: asset.switchPort ?? "", room: asset.room ?? "", managementUrl: asset.managementUrl ?? "", splashtopUrl: asset.splashtopUrl ?? "", driverUrl: asset.driverUrl ?? "", firmwareVersion: asset.firmwareVersion ?? "", portCount: asset.portCount ?? "", os: asset.os ?? "", ram: asset.ram ?? "", cpu: asset.cpu ?? "", storageCapacity: asset.storageCapacity ?? "", purchaseDate: asset.purchaseDate ? asset.purchaseDate.slice(0, 10) : "", warrantyExpiry: asset.warrantyExpiry ? asset.warrantyExpiry.slice(0, 10) : "", endOfLife: asset.endOfLife ? asset.endOfLife.slice(0, 10) : "", endOfSupport: asset.endOfSupport ? asset.endOfSupport.slice(0, 10) : "", leaseEnd: asset.leaseEnd ? asset.leaseEnd.slice(0, 10) : "", cost: asset.cost != null ? (asset.cost / 100).toFixed(2) : "", notes: asset.notes ?? "", assetTypeId: asset.assetTypeId ?? "", status: asset.status, personId: asset.personId ?? "", rdpEnabled: asset.rdpEnabled, rdpHost: asset.rdpHost ?? "", rdpPort: asset.rdpPort ?? "", vncEnabled: asset.vncEnabled, vncHost: asset.vncHost ?? "", vncPort: asset.vncPort ?? "" })
  }

  function addAssetPhotos(files: File[]) {
    const MAX = 100 * 1024 * 1024 // matches MAX_SIZE in lib/files/store.ts
    const tooBig = files.filter(f => f.size > MAX)
    setAssetPhotoErr(tooBig.length ? `${tooBig.map(f => f.name).join(", ")} is over 100 MB` : null)
    setAssetPhotos(p => [...p, ...files.filter(f => f.size <= MAX)])
  }

  async function saveAsset() {
    if (!assetForm.locationId || !assetForm.name.trim()) return
    setSavingAsset(true)
    try {
      const res = await fetch(`/api/clients/${id}/assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assetForm),
      })
      if (res.ok) {
        const newAsset = await res.json()
        let failed = 0
        for (const photo of assetPhotos) {
          const fd = new FormData()
          fd.append("file", photo)
          fd.append("entityType", "asset")
          fd.append("entityId", newAsset.id)
          const up = await fetch("/api/attachments", { method: "POST", body: fd }).catch(() => null)
          if (!up || !up.ok) failed++
        }
        setAssetPhotos([])
        if (failed > 0) {
          // The asset exists; tell the tech before navigating so they can re-add from the asset page.
          alert(`Asset created, but ${failed} of ${assetPhotos.length} photo(s) failed to upload. Add them again from the asset's Attachments panel.`)
        }
        router.push(`/assets/${newAsset.id}`)
      }
    } catch {}
    finally { setSavingAsset(false) }
  }

  async function updateAsset(assetId: string) {
    setSavingAssetEdit(true)
    try {
      const res = await fetch(`/api/assets/${assetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assetEditForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setAssets(a => a.map(x => x.id === assetId ? { ...x, ...updated } : x))
        setEditingAsset(null)
      }
    } catch {}
    finally { setSavingAssetEdit(false) }
  }

  async function updatePerson(personId: string) {
    setSavingPersonEdit(true)
    try {
      const res = await fetch(`/api/clients/${id}/users/${personId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(personEditForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setClient(c => c ? { ...c, people: c.people.map(x => x.id === personId ? { ...x, ...updated } : x) } : c)
        setEditingPersonId(null)
      }
    } catch {}
    finally { setSavingPersonEdit(false) }
  }

  // Group assets by type (custom AssetType takes precedence over legacy category enum)
  const getTypeLabel = (asset: Asset) => asset.assetType?.name ?? categoryLabel[asset.category] ?? asset.category
  const getTypeKey = (asset: Asset) => asset.assetTypeId ?? asset.category

  const filteredAssets = assets.filter(asset => {
    const q = assetSearch.toLowerCase()
    if (q) {
      const ifaceText = (asset.interfaces ?? []).map(i => `${i.ipAddress ?? ""} ${i.macAddress ?? ""}`).join(" ")
      const hay = `${asset.name} ${asset.friendlyName ?? ""} ${asset.serial ?? ""} ${asset.ipAddress ?? ""} ${asset.macAddress ?? ""} ${ifaceText} ${asset.make ?? ""} ${asset.model ?? ""} ${asset.person?.name ?? ""}`.toLowerCase()
      // MACs are typed with ":" "-" or nothing — match ignoring separators too
      const strip = (v: string) => v.replace(/[:\-.]/g, "")
      if (!hay.includes(q) && !(q.length >= 4 && strip(hay).includes(strip(q)))) return false
    }
    if (assetStatusFilter !== "ALL" && asset.status !== assetStatusFilter) return false
    if (assetTypeFilter !== "ALL" && getTypeKey(asset) !== assetTypeFilter) return false
    if (assetSourceFilter !== "ALL" && (asset.dataSource ?? "MANUAL") !== assetSourceFilter) return false
    return true
  })

  // Distinct dataSource values present in this client's asset set —
  // drives the Source filter chip below. Always include MANUAL since a
  // null dataSource collapses to it.
  const sourceOptions = Array.from(
    new Set(["MANUAL", ...assets.map(a => a.dataSource ?? "MANUAL")]),
  ).sort()

  const matchq = (q: string, ...fields: (string | null | undefined)[]) => {
    const needle = q.trim().toLowerCase()
    if (!needle) return true
    return fields.some(f => (f ?? "").toLowerCase().includes(needle))
  }
  const filteredCredentials = credentials.filter((c: any) =>
    matchq(credSearch, c.label, c.username, c.url, c.notes, c.user?.name)
  )
  const filteredLicenses = licenses.filter((l: any) =>
    matchq(licenseSearch, l.name, l.vendor, l.vendorRef?.name, l.notes, l.person?.name)
  )
  const filteredSubscriptions = subscriptions.filter((s: any) =>
    matchq(subSearch, s.name, s.vendor, s.status, s.billingTerm, s.person?.name)
  )
  const filteredApplications = applications.filter((a: any) =>
    matchq(appSearch, a.name, a.vendor, a.version, a.notes, a.person?.name)
  )
  const filteredClientVendors = clientVendors.filter((v: any) =>
    matchq(vendorSearch, v.name, v.category, v.notes)
  )
  const filteredWebsites = websites.filter((w: any) =>
    matchq(websiteSearch, w.domain, w.label, w.registrar, w.notes, w.accountNumber)
  )

  const assetsByType = filteredAssets.reduce((acc, asset) => {
    const key = getTypeKey(asset)
    if (!acc[key]) acc[key] = []
    acc[key].push(asset)
    return acc
  }, {} as Record<string, Asset[]>)

  const assetSortValue = (a: Asset): string => {
    switch (assetSort.key) {
      case "ip": return ipSortKey(assetIps(a)[0])
      case "makeModel": return [a.make, a.model].filter(Boolean).join(" ").toLowerCase() || "~"
      case "serial": return (a.serial ?? "").toLowerCase() || "~"
      case "user": return (a.person?.name ?? "").toLowerCase() || "~"
      case "status": return a.status
      default: return (a.friendlyName || a.name).toLowerCase()
    }
  }
  for (const key of Object.keys(assetsByType)) {
    assetsByType[key].sort((x, y) => {
      const vx = assetSortValue(x), vy = assetSortValue(y)
      // blanks ("~") stay at the bottom regardless of direction
      if (vx === "~" && vy !== "~") return 1
      if (vy === "~" && vx !== "~") return -1
      return (vx < vy ? -1 : vx > vy ? 1 : 0) * assetSort.dir
        || (x.friendlyName || x.name).localeCompare(y.friendlyName || y.name)
    })
  }
  const toggleAssetSort = (key: AssetSortKey) =>
    setAssetSort(s => s.key === key ? { key, dir: (s.dir === 1 ? -1 : 1) } : { key, dir: 1 })

  const typeKeys = Object.keys(assetsByType).sort((a, b) => {
    const labelA = assetsByType[a][0] ? getTypeLabel(assetsByType[a][0]) : a
    const labelB = assetsByType[b][0] ? getTypeLabel(assetsByType[b][0]) : b
    return labelA.localeCompare(labelB)
  })

  // Hand the asset page the list as currently filtered/sorted, for its Prev / Next.
  function rememberAssetNav() {
    try {
      const list = typeKeys.flatMap(t => assetsByType[t])
      sessionStorage.setItem(ASSET_NAV_KEY(String(id)), JSON.stringify({
        ids: list.map(a => a.id), names: list.map(a => a.friendlyName || a.name), savedAt: Date.now(),
      }))
    } catch { /* storage full / disabled — prev/next just won't show */ }
  }

  if (loadingClient) return (
    <AppShell>
      <div style={{ padding: "32px", color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
    </AppShell>
  )

  async function fetchWebsites() {
    setLoadingWebsites(true)
    try {
      const res = await fetch(`/api/clients/${id}/websites`)
      setWebsites(await res.json())
    } catch {}
    finally { setLoadingWebsites(false) }
  }

  async function fetchDomainThreshold() {
    try {
      const res = await fetch("/api/settings/domain-threshold")
      const data = await res.json()
      setDomainThreshold(data.days)
    } catch {}
  }

  async function addWebsite() {
    if (!websiteForm.domain.trim()) return
    setSavingWebsite(true)
    try {
      const res = await fetch(`/api/clients/${id}/websites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(websiteForm),
      })
      if (res.ok) {
        const site = await res.json()
        setWebsites(w => [...w, site])
        setWebsiteForm({ domain: "", label: "", registrar: "", registrarVendorId: "", registrarUrl: "", accountNumber: "", credentialId: "", autoRenew: false, uptimeEnabled: false, notes: "" })
        setShowAddWebsite(false)
      }
    } catch {}
    finally { setSavingWebsite(false) }
  }

  async function deleteWebsite(websiteId: string) {
    if (!confirm("Remove this domain?")) return
    try {
      await fetch(`/api/clients/${id}/websites/${websiteId}`, { method: "DELETE" })
      setWebsites(w => w.filter(s => s.id !== websiteId))
    } catch {}
  }

  async function updateWebsite(websiteId: string) {
    try {
      const res = await fetch(`/api/clients/${id}/websites/${websiteId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(websiteEditForm),
      })
      if (res.ok) {
        const updated = await res.json()
        setWebsites(w => w.map(s => s.id === websiteId ? updated : s))
        setEditingWebsite(null)
      }
    } catch {}
  }

  async function checkWebsite(websiteId: string) {
    setCheckingWebsite(websiteId)
    try {
      const res = await fetch(`/api/clients/${id}/websites/${websiteId}/check`, { method: "POST" })
      if (res.ok) {
        const updated = await res.json()
        setWebsites(w => w.map(s => s.id === websiteId ? updated : s))
      }
    } catch {}
    finally { setCheckingWebsite(null) }
  }

  function expiryBadge(expiresAt: string | null) {
    if (!expiresAt) return { label: "Not checked", color: "var(--color-text-muted)", bg: "var(--color-background-hover)" }
    const days = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 86400000)
    if (days < 0) return { label: "Expired", color: "var(--color-text-danger)", bg: "var(--color-background-danger)" }
    if (days <= 7) return { label: `${days}d left`, color: "var(--color-text-danger)", bg: "var(--color-background-danger)" }
    if (days <= domainThreshold) return { label: `${days}d left`, color: "var(--color-text-warning)", bg: "var(--color-background-warning)" }
    return { label: `${days}d left`, color: "var(--color-text-success)", bg: "var(--color-background-success)" }
  }

  if (!client) return null

  return (
    <AppShell>
      <div style={{ padding: "32px" }}>
        <div style={{ marginBottom: "4px" }}>
          <span onClick={() => router.push("/clients")} style={{ fontSize: "13px", color: "var(--color-text-secondary)", cursor: "pointer" }}>Clients</span>
          <span style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}> / </span>
          <span style={{ fontSize: "13px", color: "var(--color-text-primary)" }}>{client.name}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px 12px", marginBottom: "20px", marginTop: "8px", position: "relative" }}>
          <h1 style={{ fontSize: "22px", fontWeight: 500, minWidth: 0 }}>{client.name}</h1>
          <span style={{
            fontSize: "12px", padding: "3px 8px", borderRadius: "6px",
            background: "var(--color-background-secondary)",
            border: "0.5px solid var(--color-border-tertiary)",
            color: "var(--color-text-secondary)",
          }}>
            {client.type === "BUSINESS" ? "Business" : "Residential"}
          </span>
          <button
            onClick={() => setScopedSearchOpen(true)}
            title="Search within this client (/)"
            style={{
              fontSize: "12px", padding: "3px 10px",
              borderRadius: "10px",
              border: "0.5px solid var(--color-border-secondary)",
              background: "var(--color-background-secondary)",
              color: "var(--color-text-secondary)",
              cursor: "pointer", whiteSpace: "nowrap",
              display: "flex", alignItems: "center", gap: "6px",
            }}
          >
            <span style={{ opacity: 0.7 }}>🔍</span>
            Search in client
            <kbd style={{
              fontSize: "10px", padding: "1px 5px", borderRadius: "3px",
              background: "var(--color-background-primary)",
              border: "0.5px solid var(--color-border-tertiary)",
            }}>/</kbd>
          </button>
          {completeness && (
            <>
              <button
                onClick={() => setCompletenessOpen(v => !v)}
                title="Click to see what's missing"
                style={{
                  fontSize: "12px", fontWeight: 600, padding: "3px 10px",
                  borderRadius: "10px", border: "none", cursor: "pointer",
                  ...(completeness.score >= 80
                    ? { background: "rgba(0,212,170,0.14)", color: "var(--accent2)" }
                    : completeness.score >= 50
                    ? { background: "rgba(255,179,71,0.14)", color: "var(--warn)" }
                    : { background: "rgba(255,77,109,0.14)", color: "var(--danger)" }),
                }}
              >
                {completeness.score}% complete
              </button>
              {completenessOpen && (
                <div style={{
                  position: "absolute", top: "36px", left: "calc(100% - 240px)",
                  zIndex: 10, minWidth: "280px",
                  background: "var(--color-background-primary)",
                  border: "0.5px solid var(--color-border-secondary)",
                  borderRadius: "10px", padding: "14px",
                  boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
                }}>
                  <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--color-text-secondary)", marginBottom: "10px" }}>
                    Documentation completeness
                  </div>
                  {completeness.checks.map((c) => (
                    <div key={c.label} style={{ display: "flex", justifyContent: "space-between", gap: "8px", padding: "4px 0", fontSize: "13px" }}>
                      <span style={{ color: c.met ? "var(--color-text-primary)" : "var(--color-text-secondary)" }}>
                        {c.met ? "✓" : "○"} {c.label}
                      </span>
                      <span style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>+{c.weight}</span>
                    </div>
                  ))}
                  <button
                    onClick={() => setCompletenessOpen(false)}
                    style={{
                      marginTop: "8px", fontSize: "11px",
                      background: "none", border: "none", cursor: "pointer",
                      color: "var(--color-text-secondary)",
                    }}
                  >
                    Close
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Desktop: the context sidebar is the client nav. Phones: this button
            opens the same nav as a sheet. */}
        <button type="button" className="dh-mobile-section-btn" onClick={() => window.dispatchEvent(new Event("dochub:open-nav"))}>
          <span>{activeTab === "Dashboard" ? "Overview" : activeTab === "Network" ? `Network · ${NETWORK_SUBS.find((x) => x.sub === networkSubTab)?.label ?? ""}` : activeTab}</span>
          <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Sections ▾</span>
        </button>

        {activeTab === "Dashboard" && (
          <ClientOverview
            clientId={client.id}
            counts={tabCounts}
            completeness={completeness}
            statusSlot={<><div style={{ marginBottom: 10 }}><AssetDuplicatesBanner clientId={client.id} isAdmin={isAdmin} /></div><div style={{ marginBottom: 14 }}><StatusTiles clientId={client.id} isAdmin={isAdmin} /></div></>}
            changesSlot={<ChangesCard clientId={client.id} limit={12} days={14} />}
          />
        )}

        {activeTab === "Client Settings" && (
          <div style={{ maxWidth: 760, display: "flex", flexDirection: "column", gap: 16 }}>
            <section className="dh-card">
              <div className="dh-card-head"><span className="dh-card-title">Client details</span></div>
              {!editingClient ? (
                <>
                  {[
                    { label: "Name", value: client.name },
                    { label: "Type", value: client.type === "BUSINESS" ? "Business" : "Residential" },
                    { label: "Syncro ID", value: client.syncroId ?? "Not linked" },
                    { label: "Status", value: client.isActive ? "Active" : "Inactive" },
                    { label: "Locations", value: String(client.locations.length) },
                    { label: "People", value: String(client.people.length) },
                  ].map(({ label, value }) => (
                    <div key={label} className="dh-row" style={{ justifyContent: "space-between" }}>
                      <span style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>{label}</span>
                      <span style={{ fontSize: 13 }}>{value}</span>
                    </div>
                  ))}
                  <div className="dh-row" style={{ alignItems: "flex-start", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Notes</span>
                    <span style={{ fontSize: 13, whiteSpace: "pre-wrap", textAlign: "right", maxWidth: "70%" }}>{client.notes || "—"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setClientForm({ name: client.name, type: client.type, notes: client.notes ?? "" }); setEditingClient(true) }}
                    style={{ marginTop: 12, fontSize: 13, padding: "8px 14px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-primary)", cursor: "pointer" }}
                  >
                    Edit details
                  </button>
                </>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <label style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Name
                    <input value={clientForm.name} onChange={(e) => setClientForm((f) => ({ ...f, name: e.target.value }))}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: "8px 10px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontSize: 14 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Type
                    <select value={clientForm.type} onChange={(e) => setClientForm((f) => ({ ...f, type: e.target.value }))}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: "8px 10px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontSize: 14 }}>
                      <option value="BUSINESS">Business</option>
                      <option value="RESIDENTIAL">Residential</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Notes (shown on the Overview)
                    <textarea rows={5} value={clientForm.notes} onChange={(e) => setClientForm((f) => ({ ...f, notes: e.target.value }))}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: "8px 10px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontSize: 14, fontFamily: "var(--sans)" }} />
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" onClick={saveClient} disabled={savingClient || !clientForm.name.trim()}
                      style={{ fontSize: 13, padding: "8px 14px", borderRadius: 6, border: "none", background: "var(--accent)", color: "#fff", cursor: "pointer" }}>
                      {savingClient ? "Saving…" : "Save"}
                    </button>
                    <button type="button" onClick={() => setEditingClient(false)}
                      style={{ fontSize: 13, padding: "8px 14px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer" }}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </section>
            <LifecycleRunbooksCard
              clientId={client.id}
              initial={{
                onboardingRunbookId:  client.onboardingRunbookId,
                offboardingRunbookId: client.offboardingRunbookId,
                newClientRunbookId:   client.newClientRunbookId,
              }}
            />
            {isAdmin && <BreezeOrgPicker clientId={client.id} />}
            {isAdmin && (
              <section className="dh-card">
                <div className="dh-card-head"><span className="dh-card-title">Export</span></div>
                <ExportCsvMenu clientId={String(id)} />
              </section>
            )}
          </div>
        )}

        {activeTab === "Locations" && (
          <div style={{ maxWidth: "700px" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
              <button onClick={() => setShowAddLocation(true)} className="btn btn-secondary">Add location</button>
            </div>

            {showAddLocation && (
              <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "10px", padding: "20px", marginBottom: "16px" }}>
                <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "16px" }}>New location</div>
                {[
                  { key: "name", label: "Name", placeholder: "e.g. Main Office" },
                  { key: "address", label: "Address", placeholder: "" },
                  { key: "city", label: "City", placeholder: "" },
                  { key: "state", label: "State", placeholder: "" },
                  { key: "zip", label: "ZIP", placeholder: "" },
                ].map(({ key, label, placeholder }) => (
                  <div key={key} style={{ marginBottom: "10px" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                    <input value={addLocationForm[key as keyof typeof addLocationForm]} onChange={e => setAddLocationForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }} />
                  </div>
                ))}
                <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                  <button onClick={addLocation} disabled={savingLocation} className="btn btn-primary">
                    {savingLocation ? "Saving..." : "Add"}
                  </button>
                  <button onClick={() => setShowAddLocation(false)} className="btn btn-ghost">Cancel</button>
                </div>
              </div>
            )}

            {client.locations.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No locations yet.</div>
            ) : client.locations.map((loc) => (
              <div key={loc.id} style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", padding: "16px", marginBottom: "10px" }}>
                {editingLocation === loc.id ? (
                  <div>
                    {[
                      { key: "name", label: "Name" },
                      { key: "address", label: "Address" },
                      { key: "city", label: "City" },
                      { key: "state", label: "State" },
                      { key: "zip", label: "ZIP" },
                      { key: "notes", label: "Notes" },
                    ].map(({ key, label }) => (
                      <div key={key} style={{ marginBottom: "10px" }}>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                        <input value={locationForm[key as keyof typeof locationForm]} onChange={e => setLocationForm(f => ({ ...f, [key]: e.target.value }))}
                          style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }} />
                      </div>
                    ))}
                    {((loc as any).ispName || (loc as any).wanIp) && (
                      <div style={{ marginBottom: "10px", padding: "8px 12px", background: "var(--color-background-hover)", borderRadius: "8px", fontSize: "12px", color: "var(--color-text-muted)" }}>
                        Legacy ISP / WAN fields are now read-only. Manage them under <strong>Network → Circuits</strong>.
                        {(loc as any).ispName && <div style={{ marginTop: "4px" }}>ISP: <span style={{ fontFamily: "monospace" }}>{(loc as any).ispName}</span></div>}
                        {(loc as any).wanIp && <div>WAN IP: <span style={{ fontFamily: "monospace" }}>{(loc as any).wanIp}</span></div>}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                      <button onClick={() => saveLocation(loc.id)} disabled={savingLocation} className="btn btn-primary">
                        {savingLocation ? "Saving..." : "Save"}
                      </button>
                      <button onClick={() => setEditingLocation(null)} className="btn btn-ghost">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div style={{ fontSize: "14px", fontWeight: 500 }}>{loc.name}</div>
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <CastButton url={`/locations/${loc.id}`} label={loc.name} clientId={String(id)} size={22} />
                        <a href={`/locations/${loc.id}`} style={{ fontSize: "12px", color: "var(--color-accent)", textDecoration: "none" }}>Open →</a>
                        <button onClick={() => { setEditingLocation(loc.id); setLocationForm({ name: loc.name, address: loc.address ?? "", city: loc.city ?? "", state: loc.state ?? "", zip: (loc as any).zip ?? "", ispName: (loc as any).ispName ?? "", wanIp: (loc as any).wanIp ?? "", notes: (loc as any).notes ?? "" }) }} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Edit</button>
                      </div>
                    </div>
                    {(loc.address || loc.city) && (
                      <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", marginTop: "4px", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                        <span>{[loc.address, loc.city, loc.state].filter(Boolean).join(", ")}</span>
                        <a href={`https://maps.google.com/?q=${encodeURIComponent([loc.address, loc.city, loc.state].filter(Boolean).join(", "))}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: "12px", color: "var(--color-accent)", textDecoration: "none" }}>↗ Directions</a>
                      </div>
                    )}
                    {((loc as any).ispName || (loc as any).wanIp) && (
                      <div style={{ marginTop: "8px", fontSize: "12px", color: "var(--color-text-muted)", fontStyle: "italic" }}>
                        Legacy ISP/WAN fields present — promote under <button onClick={() => { setActiveTab("Network"); setNetworkSubTab("circuits") }} style={{ fontSize: "12px", color: "var(--color-accent)", background: "none", border: "none", cursor: "pointer", padding: 0, textDecoration: "underline" }}>Network → Circuits</button>.
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {activeTab === "People" && (
          <div>
            <IdentityPanel clientName={client.name} role={session?.user?.role} />
          <div style={{ display: "flex", gap: "20px", alignItems: "flex-start" }}>
            {/* People list */}
            <div style={{ width: "260px", flexShrink: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <div style={{ fontSize: "11px", fontWeight: 600, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.07em" }}>
                  People ({client.people.length})
                </div>
                <button
                  onClick={() => setShowAddPerson(v => !v)}
                  className="btn btn-ghost btn-sm"
                >
                  {showAddPerson ? "Cancel" : "+ Add"}
                </button>
              </div>

              {showAddPerson && (
                <div style={{ marginBottom: "12px", padding: "10px", background: "var(--color-background-primary)", borderRadius: "7px", border: "0.5px solid var(--color-border-tertiary)" }}>
                  {[
                    { key: "name", label: "Name *", placeholder: "John Smith" },
                    { key: "email", label: "Email", placeholder: "john@company.com" },
                    { key: "phone", label: "Phone", placeholder: "(555) 123-4567" },
                    { key: "mobile", label: "Mobile", placeholder: "(555) 987-6543" },
                    { key: "jobTitle", label: "Job Title", placeholder: "Office Manager" },
                    { key: "role", label: "Role", placeholder: "e.g. IT Manager" },
                    { key: "m365Upn", label: "M365 UPN", placeholder: "john@company.com" },
                    { key: "notes", label: "Notes", placeholder: "" },
                  ].map(f => (
                    <div key={f.key} style={{ marginBottom: "6px" }}>
                      <label style={{ fontSize: "11px", color: "var(--color-text-muted)", display: "block", marginBottom: "2px" }}>{f.label}</label>
                      <input
                        value={(personForm as any)[f.key]}
                        onChange={e => setPersonForm(prev => {
                          const next = { ...prev, [f.key]: e.target.value }
                          // M365 UPN is the email for the vast majority of users — keep
                          // it mirroring email until the tech deliberately diverges it.
                          if (f.key === "email" && (!prev.m365Upn || prev.m365Upn === prev.email)) next.m365Upn = e.target.value
                          return next
                        })}
                        placeholder={f.placeholder}
                        style={{ width: "100%", padding: "5px 8px", fontSize: "12px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "6px", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}
                      />
                    </div>
                  ))}
                  <div style={{ display: "flex", gap: "12px", marginBottom: "8px", marginTop: "4px" }}>
                    {[["isPrimary", "Primary"], ["isBilling", "Billing"], ["isEscalation", "Escalation"]].map(([key, label]) => (
                      <label key={key} style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "12px", cursor: "pointer" }}>
                        <input type="checkbox" checked={(personForm as any)[key]} onChange={e => setPersonForm(f => ({ ...f, [key]: e.target.checked }))} />
                        {label}
                      </label>
                    ))}
                  </div>
                  <button
                    onClick={createPerson}
                    disabled={savingPerson || !personForm.name.trim()}
                    className="btn btn-primary"
                    style={{ opacity: savingPerson || !personForm.name.trim() ? 0.5 : 1 }}
                  >
                    {savingPerson ? "Saving..." : "Save"}
                  </button>
                  <span style={{ fontSize: "10px", color: "var(--color-text-muted)", marginLeft: "8px" }}>Also syncs to TicketHub</span>
                </div>
              )}

              {client.people.length === 0 && !showAddPerson ? (
                <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No people yet. Click + Add to create one.</div>
              ) : client.people.map((person) => (
                <div key={person.id} onClick={() => { setEditingPersonId(null); selectPerson(person.id) }} style={{
                  background: selectedPersonId === person.id ? "var(--color-background-secondary)" : "transparent",
                  border: selectedPersonId === person.id ? "0.5px solid var(--color-border-secondary)" : "0.5px solid transparent",
                  borderLeft: selectedPersonId === person.id ? "2px solid var(--color-text-primary)" : "2px solid transparent",
                  borderRadius: "8px", padding: "10px 12px", marginBottom: "6px",
                  cursor: "pointer",
                }}
                  onMouseEnter={e => { if (selectedPersonId !== person.id) e.currentTarget.style.background = "var(--color-background-secondary)" }}
                  onMouseLeave={e => { if (selectedPersonId !== person.id) e.currentTarget.style.background = "transparent" }}
                >
                  <div style={{ fontSize: "14px", fontWeight: selectedPersonId === person.id ? 500 : 400 }}>{person.name}</div>
                  {(person.role || person.jobTitle) && <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "1px" }}>{person.role || person.jobTitle}</div>}
                  {person.email && <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "1px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{person.email}</div>}
                  <div style={{ display: "flex", gap: "4px", marginTop: "4px", flexWrap: "wrap" }}>
                    {person.isPrimary && <span style={{ fontSize: "10px", padding: "1px 5px", borderRadius: "4px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)" }}>Primary</span>}
                    {person.isBilling && <span style={{ fontSize: "10px", padding: "1px 5px", borderRadius: "4px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)" }}>Billing</span>}
                    {person.isEscalation && <span style={{ fontSize: "10px", padding: "1px 5px", borderRadius: "4px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)" }}>Escalation</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Context panel */}
            {selectedPersonId && (() => {
              const person = client.people.find(p => p.id === selectedPersonId)!
              if (!person) return null
              return (
                <div style={{ flex: 1, minWidth: 0, position: "sticky", top: "32px" }}>
                  {/* Person header */}
                  <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", padding: "16px 20px", marginBottom: "12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div style={{ fontSize: "16px", fontWeight: 500 }}>{person.name}</div>
                        {(person.role || person.jobTitle) && <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", marginTop: "2px" }}>{[person.role, person.jobTitle].filter(Boolean).join(" / ")}</div>}
                      </div>
                      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                        <button onClick={() => { setEditingPersonId(person.id); setPersonEditForm({ name: person.name, role: person.role ?? "", email: person.email ?? "", phone: person.phone ?? "", mobile: person.mobile ?? "", jobTitle: person.jobTitle ?? "", m365Upn: person.m365Upn ?? "", notes: person.notes ?? "", isPrimary: person.isPrimary, isBilling: person.isBilling, isEscalation: person.isEscalation }) }} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Edit</button>
                        <button onClick={() => { setSelectedPersonId(null); setPersonSummary(null) }} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>✕</button>
                      </div>
                    </div>
                    {(person.email || person.phone || person.mobile || person.m365Upn) && (
                      <div style={{ marginTop: "10px", display: "flex", flexWrap: "wrap", gap: "12px" }}>
                        {person.email && <a href={`mailto:${person.email}`} style={{ fontSize: "12px", color: "var(--color-accent)", textDecoration: "none" }}>✉ {person.email}</a>}
                        {person.phone && <a href={`tel:${person.phone}`} style={{ fontSize: "12px", color: "var(--color-accent)", textDecoration: "none" }}>☎ {person.phone}</a>}
                        {person.mobile && <><a href={`tel:${person.mobile}`} style={{ fontSize: "12px", color: "var(--color-accent)", textDecoration: "none" }}>☎ {person.mobile}</a><a href={`sms:${person.mobile}`} style={{ fontSize: "12px", color: "var(--color-accent)", textDecoration: "none" }}>💬 text</a></>}
                        {person.m365Upn && <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", fontFamily: "monospace" }}>{person.m365Upn}</span>}
                      </div>
                    )}
                    {person.notes && <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "8px", borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: "8px" }}>{person.notes}</div>}
                  </div>

                  {editingPersonId === person.id && (
                    <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "10px", padding: "16px 20px", marginBottom: "12px" }}>
                      <div style={{ fontSize: "14px", fontWeight: 500, marginBottom: "12px" }}>Edit person</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                        {[
                          { key: "name", label: "Name" }, { key: "role", label: "Role" },
                          { key: "email", label: "Email" }, { key: "phone", label: "Phone" },
                          { key: "mobile", label: "Mobile" }, { key: "jobTitle", label: "Job Title" },
                          { key: "m365Upn", label: "M365 UPN" }, { key: "notes", label: "Notes" },
                        ].map(({ key, label }) => (
                          <div key={key} style={key === "notes" ? { gridColumn: "1 / -1" } : {}}>
                            <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                            <input value={personEditForm[key] ?? ""} onChange={e => setPersonEditForm((f: any) => ({ ...f, [key]: e.target.value }))}
                              style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                          </div>
                        ))}
                        <div style={{ gridColumn: "1 / -1", display: "flex", gap: "16px" }}>
                          {[["isPrimary", "Primary"], ["isBilling", "Billing"], ["isEscalation", "Escalation"]].map(([key, label]) => (
                            <label key={key} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer" }}>
                              <input type="checkbox" checked={!!personEditForm[key]} onChange={e => setPersonEditForm((f: any) => ({ ...f, [key]: e.target.checked }))} />
                              {label}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button onClick={() => updatePerson(person.id)} disabled={savingPersonEdit} className="btn btn-primary">{savingPersonEdit ? "Saving..." : "Save"}</button>
                        <button onClick={() => setEditingPersonId(null)} className="btn btn-ghost">Cancel</button>
                      </div>
                    </div>
                  )}

                  {loadingPersonSummary ? (
                    <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", padding: "12px 0" }}>Loading...</div>
                  ) : personSummary && (() => {
                    const sections = [
                      {
                        label: "Devices", count: personSummary.assets.length,
                        items: personSummary.assets.map(a => ({
                          primary: a.name,
                          secondary: [a.assetType?.name, [a.make, a.model].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
                          badge: a.status !== "ACTIVE" ? a.status.charAt(0) + a.status.slice(1).toLowerCase() : null,
                          onClick: () => { setActiveTab("Assets"); if (assets.length === 0) fetchAssets() },
                        })),
                      },
                      {
                        label: "Credentials", count: personSummary.credentials.length,
                        items: personSummary.credentials.map(c => ({
                          primary: c.label,
                          secondary: c.username ?? null,
                          badge: null,
                          onClick: () => setActiveTab("Credentials"),
                        })),
                      },
                      {
                        label: "Licenses", count: personSummary.licenses.length,
                        items: personSummary.licenses.map(l => ({
                          primary: l.name,
                          secondary: l.vendor ?? null,
                          badge: null,
                          onClick: () => setActiveTab("Licenses"),
                        })),
                      },
                      {
                        label: "Applications", count: personSummary.applications.length,
                        items: personSummary.applications.map(a => ({
                          primary: a.name,
                          secondary: a.vendor ?? null,
                          badge: null,
                          onClick: () => setActiveTab("Applications"),
                        })),
                      },
                    ]
                    return (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                        {sections.map(section => (
                          <div key={section.label} style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", overflow: "hidden" }}>
                            <div style={{ padding: "10px 14px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span style={{ fontSize: "12px", fontWeight: 500, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{section.label}</span>
                              <span style={{ fontSize: "12px", fontWeight: 500, color: section.count > 0 ? "var(--color-text-primary)" : "var(--color-text-secondary)", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", padding: "1px 7px" }}>{section.count}</span>
                            </div>
                            {section.items.length === 0 ? (
                              <div style={{ padding: "10px 14px", fontSize: "12px", color: "var(--color-text-secondary)" }}>None</div>
                            ) : section.items.map((item, i) => (
                              <div key={i} onClick={item.onClick} style={{ padding: "8px 14px", borderBottom: i < section.items.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                                onMouseEnter={e => (e.currentTarget.style.background = "var(--color-background-primary)")}
                                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.primary}</div>
                                  {item.secondary && <div style={{ fontSize: "11px", color: "var(--color-text-secondary)", marginTop: "1px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.secondary}</div>}
                                </div>
                                {item.badge && <span style={{ fontSize: "10px", color: "var(--color-text-secondary)", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "4px", padding: "1px 5px", marginLeft: "8px", flexShrink: 0 }}>{item.badge}</span>}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              )
            })()}
          </div>
          </div>
        )}

        {activeTab === "Assets" && (
          <div style={{ maxWidth: "1240px" }}>
            <AssetDuplicatesBanner clientId={client.id} isAdmin={isAdmin} />
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
              <button onClick={() => { setShowAddAsset(true); if (assetTypes.length === 0) fetchAssetTypes(); if (subnets.length === 0) fetchSubnets() }} className="btn btn-secondary">
                New asset
              </button>
            </div>

            {discovered.length > 0 && (
              <div style={{ background: "rgba(61,111,255,0.06)", border: "0.5px solid rgba(61,111,255,0.3)", borderRadius: "10px", padding: "14px 16px", marginBottom: "20px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--color-text-primary)" }}>Discovered by Breeze</span>
                  <span style={{ fontSize: "11px", padding: "1px 7px", borderRadius: "4px", background: "rgba(61,111,255,0.15)", color: "var(--accent)" }}>{discovered.length}</span>
                </div>
                <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginBottom: "10px" }}>
                  Breeze found this network gear at the client&apos;s site, but it isn&apos;t documented yet. Confirm to create a prefilled asset. (Computers with the Breeze agent sync automatically.)
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {discovered.map((d: any) => (
                    <div key={d.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "8px 10px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "8px" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: d.isOnline ? "var(--accent2)" : "var(--color-text-muted)", flexShrink: 0 }} />
                          <span style={{ fontSize: "13px", fontWeight: 500 }}>{d.friendlyName || d.hostname || "Unknown device"}</span>
                          {d.role && <span style={{ fontSize: "10px", padding: "1px 5px", borderRadius: "3px", background: "var(--color-background-hover)", color: "var(--color-text-muted)" }}>{d.role}</span>}
                        </div>
                        <div style={{ fontSize: "11px", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                          {[d.os && [d.os, d.osVersion].filter(Boolean).join(" "), d.ipAddress].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </div>
                      <button onClick={() => promoteDiscovered(d.id)} disabled={promotingId === d.id}
                        className="btn btn-primary" style={{ flexShrink: 0 }}>
                        {promotingId === d.id ? "Confirming…" : "Confirm → asset"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showAddAsset && (
              <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "10px", padding: "20px", marginBottom: "20px" }}>
                <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "16px" }}>New asset</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Location *</label>
                    <select value={assetForm.locationId} onChange={e => setAssetForm(f => ({ ...f, locationId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">Select location...</option>
                      {client.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Type</label>
                    <select value={assetForm.assetTypeId} onChange={e => setAssetForm(f => ({ ...f, assetTypeId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">Select type...</option>
                      {assetTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Name / Asset ID *</label>
                    <input value={assetForm.name} onChange={e => setAssetForm((f: any) => ({ ...f, name: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} placeholder="e.g. DELL-WS-001 or HP LaserJet M404" />
                  </div>
                  {/* Template-driven fields */}
                  {(() => {
                    const tmpl = assetTypes.find(t => t.id === assetForm.assetTypeId)?.template
                    const fields = tmpl?.standardFields ?? ["make", "model", "serial", "ipAddress", "macAddress", "managementUrl", "purchaseDate", "warrantyExpiry", "notes"]
                    const inputStyle = { width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }
                    return fields.map((fk: string) => {
                      const meta = ASSET_FIELD_META[fk]
                      if (!meta) return null
                      const isFullWidth = meta.type === "textarea" || meta.type === "person-select"
                      return (
                        <div key={fk} style={isFullWidth ? { gridColumn: "1 / -1" } : {}}>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{meta.label}</label>
                          {meta.type === "textarea" ? (
                            <textarea rows={2} value={assetForm[fk] ?? ""} onChange={e => setAssetForm((f: any) => ({ ...f, [fk]: e.target.value }))} style={{ ...inputStyle, resize: "vertical" as const }} />
                          ) : meta.type === "checkbox" ? (
                            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer" }}>
                              <input type="checkbox" checked={!!assetForm[fk]} onChange={e => setAssetForm((f: any) => ({ ...f, [fk]: e.target.checked }))} />
                              {meta.label}
                            </label>
                          ) : meta.type === "person-select" ? (
                            <select value={assetForm.personId ?? ""} onChange={e => setAssetForm((f: any) => ({ ...f, personId: e.target.value }))} style={inputStyle}>
                              <option value="">Unassigned</option>
                              {client.people.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          ) : (
                            <input type={meta.type ?? "text"} value={assetForm[fk] ?? ""} onChange={e => setAssetForm((f: any) => ({ ...f, [fk]: e.target.value }))} placeholder={meta.placeholder ?? ""} style={inputStyle} />
                          )}
                          {fk === "ipAddress" && assetForm.ipAddress?.trim() && (() => {
                            const match = subnets.find((s: any) => s.cidr && ipInCidr(assetForm.ipAddress.trim(), s.cidr))
                            return match ? (
                              <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "4px", display: "flex", alignItems: "center", gap: "5px" }}>
                                <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--accent2)", display: "inline-block" }} />
                                Matches subnet <span style={{ fontFamily: "monospace", color: "var(--color-text-primary)" }}>{match.cidr}</span>{match.description ? ` · ${match.description}` : ""} — will be filed in IPAM
                              </div>
                            ) : (
                              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                                No documented subnet matches this IP{subnets.length ? "" : " (none documented yet)"}.
                              </div>
                            )
                          })()}
                        </div>
                      )
                    })
                  })()}
                  {/* Custom fields from template */}
                  {(() => {
                    const tmpl = assetTypes.find(t => t.id === assetForm.assetTypeId)?.template
                    if (!tmpl?.customFieldDefs?.length) return null
                    return (tmpl.customFieldDefs as any[]).map((cd: any) => (
                      <div key={cd.key}>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{cd.label}{cd.required ? " *" : ""}</label>
                        <input type={cd.type === "number" ? "number" : cd.type === "date" ? "date" : "text"} value={assetForm.customFields?.[cd.key] ?? ""}
                          onChange={e => setAssetForm((f: any) => ({ ...f, customFields: { ...f.customFields, [cd.key]: e.target.value } }))}
                          style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                      </div>
                    ))
                  })()}
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Purchase vendor</label>
                    <select value={assetForm.purchaseVendorId} onChange={e => setAssetForm((f: any) => ({ ...f, purchaseVendorId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">— none —</option>
                      {vendorsList.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "6px" }}>Photos</label>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <button type="button" onClick={() => assetCameraRef.current?.click()} className="btn btn-secondary">📷 Take photo</button>
                    <button type="button" onClick={() => assetPhotoPickRef.current?.click()} className="btn btn-ghost">Choose photos</button>
                    {assetPhotos.map((f, i) => (
                      <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "12px", padding: "3px 8px", borderRadius: "6px", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", maxWidth: "220px" }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                        <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setAssetPhotos(p => p.filter((_, j) => j !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-muted)", padding: 0 }}>✕</button>
                      </span>
                    ))}
                  </div>
                  {assetPhotoErr && <div style={{ fontSize: "12px", color: "var(--color-text-danger)", marginTop: "4px" }}>{assetPhotoErr}</div>}
                  <input ref={assetCameraRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                    onChange={e => { const fs = Array.from(e.target.files ?? []); addAssetPhotos(fs); e.target.value = "" }} />
                  <input ref={assetPhotoPickRef} type="file" accept="image/*" multiple style={{ display: "none" }}
                    onChange={e => { const fs = Array.from(e.target.files ?? []); addAssetPhotos(fs); e.target.value = "" }} />
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={saveAsset} disabled={savingAsset} className="btn btn-primary">
                    {savingAsset ? "Saving..." : "Create asset"}
                  </button>
                  <button onClick={() => { setShowAddAsset(false); setAssetPhotos([]); setAssetPhotoErr(null) }} className="btn btn-ghost">Cancel</button>
                </div>
              </div>
            )}

            {assets.length > 0 && (
              <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "16px", flexWrap: "wrap" }}>
                <input
                  type="text"
                  placeholder="Search name, IP, MAC, serial…"
                  value={assetSearch}
                  onChange={e => setAssetSearch(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "13px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "7px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", width: "240px" }}
                />
                <select
                  value={assetStatusFilter}
                  onChange={e => setAssetStatusFilter(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "13px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "7px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }}
                >
                  <option value="ALL">All statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SPARE">Spare</option>
                  <option value="RETIRED">Retired</option>
                  <option value="DISPOSED">Disposed</option>
                </select>
                <select
                  value={assetTypeFilter}
                  onChange={e => setAssetTypeFilter(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "13px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "7px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }}
                >
                  <option value="ALL">All types</option>
                  {Object.keys(assets.reduce((acc, a) => { acc[getTypeKey(a)] = getTypeLabel(a); return acc }, {} as Record<string,string>)).sort((a, b) => (assets.find(x => getTypeKey(x) === a)?.assetType?.name ?? a).localeCompare(assets.find(x => getTypeKey(x) === b)?.assetType?.name ?? b)).map(key => (
                    <option key={key} value={key}>{assets.find(a => getTypeKey(a) === key)?.assetType?.name ?? key}</option>
                  ))}
                </select>
                {sourceOptions.includes("SCOUT") && (
                  <button
                    type="button"
                    onClick={() => setAssetSourceFilter(prev => prev === "SCOUT" ? "ALL" : "SCOUT")}
                    title="Show only assets imported from PCC Scout — quick review of auto-discovered rows"
                    style={{
                      padding: "6px 12px", fontSize: "13px", borderRadius: "7px", cursor: "pointer",
                      border: `0.5px solid ${assetSourceFilter === "SCOUT" ? SOURCE_DEFAULTS.SCOUT : "var(--color-border-secondary)"}`,
                      background: assetSourceFilter === "SCOUT" ? `${SOURCE_DEFAULTS.SCOUT}22` : "var(--color-background-primary)",
                      color: assetSourceFilter === "SCOUT" ? SOURCE_DEFAULTS.SCOUT : "var(--color-text-secondary)",
                      fontWeight: assetSourceFilter === "SCOUT" ? 600 : 400,
                    }}
                  >Source: Scout</button>
                )}
                {sourceOptions.length > 1 && (
                  <select
                    value={assetSourceFilter}
                    onChange={e => setAssetSourceFilter(e.target.value)}
                    title="Filter by data source — useful for reviewing auto-ingested rows from PCC Scout / UniFi / ITFlow before promoting them"
                    style={{ padding: "6px 10px", fontSize: "13px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "7px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }}
                  >
                    <option value="ALL">All sources</option>
                    {sourceOptions.map(src => (
                      <option key={src} value={src}>{SOURCE_LABELS[src] ?? src}</option>
                    ))}
                  </select>
                )}
                {(assetSearch || assetStatusFilter !== "ALL" || assetTypeFilter !== "ALL" || assetSourceFilter !== "ALL") && (
                  <button
                    onClick={() => { setAssetSearch(""); setAssetStatusFilter("ALL"); setAssetTypeFilter("ALL"); setAssetSourceFilter("ALL") }}
                    style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                  >Clear</button>
                )}
                {(assetSearch || assetStatusFilter !== "ALL" || assetTypeFilter !== "ALL" || assetSourceFilter !== "ALL") && (
                  <span style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                    {filteredAssets.length} of {assets.length}
                  </span>
                )}
              </div>
            )}

            {loadingAssets ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading assets...</div>
            ) : assets.length === 0 && !showAddAsset ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No assets found.</div>
            ) : filteredAssets.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No assets match your filters.</div>
            ) : (
              typeKeys.map(key => (
                <div key={key} style={{ marginBottom: "24px" }}>
                  <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--color-text-secondary)", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    {getTypeLabel(assetsByType[key][0])} ({assetsByType[key].length})
                  </div>
                  <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", overflow: "hidden" }}>
                    <div style={{
                      display: "grid", gridTemplateColumns: "minmax(150px, 2fr) 150px minmax(110px, 1.2fr) minmax(90px, 0.9fr) minmax(80px, 0.8fr) 80px minmax(150px, 2fr)",
                      padding: "8px 16px", background: "var(--color-background-secondary)",
                      borderBottom: "0.5px solid var(--color-border-tertiary)",
                    }}>
                      {([["name", "Name"], ["ip", "IP Address"], ["makeModel", "Make / Model"], ["serial", "Serial"], ["user", "User"], ["status", "Status"], [null, ""]] as [AssetSortKey | null, string][]).map(([k, h]) => (
                        k ? (
                          <button key={h} type="button" onClick={() => toggleAssetSort(k)}
                            aria-label={`Sort by ${h}${assetSort.key === k ? (assetSort.dir === 1 ? ", sorted ascending" : ", sorted descending") : ""}`}
                            style={{ fontSize: "12px", fontWeight: assetSort.key === k ? 600 : 500, color: assetSort.key === k ? "var(--color-text-primary)" : "var(--color-text-secondary)", background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
                            {h}{assetSort.key === k ? (assetSort.dir === 1 ? " ▲" : " ▼") : ""}
                          </button>
                        ) : <div key="actions" />
                      ))}
                    </div>
                    {assetsByType[key].map((asset, i) => editingAsset === asset.id ? (
                      <div key={asset.id} style={{ padding: "14px 16px", borderBottom: i < assetsByType[key].length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: "var(--color-background-primary)" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                          {[
                            { key: "name", label: "Name" }, { key: "friendlyName", label: "Friendly Name" },
                            { key: "make", label: "Make" }, { key: "model", label: "Model" },
                            { key: "serial", label: "Serial" }, { key: "assetTag", label: "Asset Tag" },
                            { key: "ipAddress", label: "IP Address" }, { key: "macAddress", label: "MAC Address" },
                            { key: "vlan", label: "VLAN" }, { key: "switchPort", label: "Switch Port" },
                            { key: "room", label: "Room" },
                            { key: "os", label: "OS" }, { key: "cpu", label: "CPU" },
                            { key: "ram", label: "RAM" }, { key: "storageCapacity", label: "Storage" },
                            { key: "firmwareVersion", label: "Firmware" }, { key: "portCount", label: "Port Count", type: "number" },
                            { key: "purchaseDate", label: "Purchase Date", type: "date" }, { key: "warrantyExpiry", label: "Warranty Expiry", type: "date" },
                            { key: "endOfLife", label: "End of Life", type: "date" }, { key: "endOfSupport", label: "End of Support (replace-by)", type: "date" },
                            { key: "leaseEnd", label: "Lease End", type: "date" }, { key: "cost", label: "Acquisition Cost ($)", type: "number" },
                            { key: "managementUrl", label: "Management URL" }, { key: "splashtopUrl", label: "Splashtop URL" },
                            { key: "driverUrl", label: "Driver URL" }, { key: "notes", label: "Notes" },
                          ].map(({ key, label, type }) => (
                            <div key={key} style={key === "notes" || key === "managementUrl" || key === "splashtopUrl" || key === "driverUrl" ? { gridColumn: "1 / -1" } : {}}>
                              <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                              <input type={type ?? "text"} value={assetEditForm[key] ?? ""} onChange={e => setAssetEditForm((f: any) => ({ ...f, [key]: e.target.value }))}
                                style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                            </div>
                          ))}
                          {/* RDP */}
                          <div style={{ gridColumn: "1 / -1", borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: "10px" }}>
                            <div style={{ display: "flex", gap: "16px", alignItems: "center", marginBottom: "8px" }}>
                              <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "var(--color-text-secondary)", cursor: "pointer" }}>
                                <input type="checkbox" checked={assetEditForm.rdpEnabled ?? false} onChange={e => setAssetEditForm((f: any) => ({ ...f, rdpEnabled: e.target.checked }))} />
                                Enable RDP
                              </label>
                              <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "var(--color-text-secondary)", cursor: "pointer" }}>
                                <input type="checkbox" checked={assetEditForm.vncEnabled ?? false} onChange={e => setAssetEditForm((f: any) => ({ ...f, vncEnabled: e.target.checked }))} />
                                Enable VNC
                              </label>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "10px" }}>
                              {assetEditForm.rdpEnabled && <>
                                <div>
                                  <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>RDP Host (blank = IP)</label>
                                  <input value={assetEditForm.rdpHost ?? ""} onChange={e => setAssetEditForm((f: any) => ({ ...f, rdpHost: e.target.value }))} placeholder="e.g. 192.168.1.10"
                                    style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                                </div>
                                <div>
                                  <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>RDP Port</label>
                                  <input type="number" value={assetEditForm.rdpPort ?? "3389"} onChange={e => setAssetEditForm((f: any) => ({ ...f, rdpPort: e.target.value }))} placeholder="3389"
                                    style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                                </div>
                              </>}
                              {assetEditForm.vncEnabled && <>
                                <div>
                                  <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>VNC Host (blank = IP)</label>
                                  <input value={assetEditForm.vncHost ?? ""} onChange={e => setAssetEditForm((f: any) => ({ ...f, vncHost: e.target.value }))} placeholder="e.g. 192.168.1.10"
                                    style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                                </div>
                                <div>
                                  <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>VNC Port</label>
                                  <input type="number" value={assetEditForm.vncPort ?? "5900"} onChange={e => setAssetEditForm((f: any) => ({ ...f, vncPort: e.target.value }))} placeholder="5900"
                                    style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                                </div>
                              </>}
                            </div>
                          </div>
                          <div>
                            <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Type</label>
                            <select value={assetEditForm.assetTypeId ?? ""} onChange={e => setAssetEditForm((f: any) => ({ ...f, assetTypeId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                              <option value="">No type</option>
                              {assetTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Status</label>
                            <select value={assetEditForm.status ?? "ACTIVE"} onChange={e => setAssetEditForm((f: any) => ({ ...f, status: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                              <option value="ACTIVE">Active</option>
                              <option value="RETIRING">Retiring</option>
                              <option value="SUNSET">Sunset</option>
                              <option value="RETIRED">Retired</option>
                              <option value="IN_REPAIR">In Repair</option>
                              <option value="IN_STORAGE">In Storage</option>
                              <option value="STOLEN">Stolen</option>
                              <option value="LOST">Lost</option>
                              <option value="DISPOSED">Disposed</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Person</label>
                            <select value={assetEditForm.personId ?? ""} onChange={e => setAssetEditForm((f: any) => ({ ...f, personId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                              <option value="">Unassigned</option>
                              {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <button onClick={() => updateAsset(asset.id)} disabled={savingAssetEdit} className="btn btn-primary">{savingAssetEdit ? "Saving..." : "Save"}</button>
                          <button onClick={() => setEditingAsset(null)} className="btn btn-ghost">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div key={asset.id}>
                      <div
                        onClick={e => {
                          // Buttons/links inside the row (★, History, Edit, Ports, user, remote) do their own thing.
                          if ((e.target as HTMLElement).closest("a,button,input,select,label")) return
                          rememberAssetNav()
                          router.push(`/assets/${asset.id}`)
                        }}
                        style={{
                        display: "grid", gridTemplateColumns: "minmax(150px, 2fr) 150px minmax(110px, 1.2fr) minmax(90px, 0.9fr) minmax(80px, 0.8fr) 80px minmax(150px, 2fr)",
                        padding: "10px 16px", background: "var(--color-background-primary)",
                        borderBottom: expandedAssetHistory[asset.id] !== undefined ? "none" : (i < assetsByType[key].length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none"),
                        alignItems: "center",
                        cursor: "pointer",
                        transition: "background 0.1s",
                      }}
                        onMouseEnter={e => (e.currentTarget.style.background = "var(--color-background-secondary)")}
                        onMouseLeave={e => (e.currentTarget.style.background = "var(--color-background-primary)")}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <Link href={`/assets/${asset.id}`} onClick={rememberAssetNav}
                              style={{ fontSize: "14px", fontWeight: 500, color: "var(--color-text-primary)", textDecoration: "none" }}>
                              {asset.friendlyName || asset.name}
                            </Link>
                            {boundSourceTag(asset.dataSource, asset.syncroAssetId)}
                            <CastButton url={`/assets/${asset.id}`} label={asset.friendlyName || asset.name} clientId={String(id)} size={20} />
                          </div>
                          {asset.friendlyName && asset.friendlyName !== asset.name && (
                            <div style={{ fontSize: "11px", color: "var(--color-text-muted)", fontFamily: "monospace" }}>{asset.name}</div>
                          )}
                          {asset.notes && <div title={asset.notes} style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{asset.notes.split("\n")[0]}</div>}
                        </div>
                        <IpCell ips={assetIps(asset)} />
                        <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                          {[asset.make, asset.model].filter(Boolean).join(" ") || "—"}
                        </div>
                        <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", fontFamily: "monospace" }}>
                          {asset.serial || "—"}
                        </div>
                        <div>
                          {asset.person ? (
                            <button type="button"
                              onClick={() => { setActiveTab("People"); selectPerson(asset.person!.id) }}
                              style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "5px", padding: "2px 7px", cursor: "pointer", fontFamily: "inherit", display: "inline-block" }}
                            >
                              {asset.person.name}
                            </button>
                          ) : <span style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>—</span>}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: statusColor[asset.status] ?? "var(--muted)", flexShrink: 0 }} />
                          <span style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                            {statusLabel[asset.status] ?? asset.status}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button
                            onClick={() => toggleAssetFavorite(asset.id, asset.isFavorite)}
                            title={asset.isFavorite ? "Remove from dashboard" : "Pin to dashboard"}
                            style={{ fontSize: "14px", background: "none", border: "none", cursor: "pointer", padding: "0 2px", lineHeight: 1, color: asset.isFavorite ? "var(--warn)" : "var(--color-text-muted)" }}
                          >★</button>
                          {asset.splashtopUrl && (
                            <a href={asset.splashtopUrl} title="Launch Splashtop" style={{ fontSize: "11px", padding: "2px 7px", borderRadius: "5px", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", textDecoration: "none", whiteSpace: "nowrap" }}>
                              Splashtop
                            </a>
                          )}
                          {asset.rdpEnabled && (
                            <a href={`/api/assets/${asset.id}/rdp`} title="Download RDP file" style={{ fontSize: "11px", padding: "2px 7px", borderRadius: "5px", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", textDecoration: "none" }}>
                              RDP
                            </a>
                          )}
                          {asset.vncEnabled && (
                            <a href={`vnc://${asset.vncHost || asset.ipAddress}:${asset.vncPort ?? 5900}`} title="Launch VNC" style={{ fontSize: "11px", padding: "2px 7px", borderRadius: "5px", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", textDecoration: "none" }}>
                              VNC
                            </a>
                          )}
                          {asset.managementUrl && (
                            <a href={asset.managementUrl} target="_blank" rel="noopener noreferrer" title="Open Management UI" style={{ fontSize: "11px", padding: "2px 7px", borderRadius: "5px", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", textDecoration: "none", whiteSpace: "nowrap" }}>
                              Manage
                            </a>
                          )}
                          {asset.assetType?.template?.showSwitchPanel && (
                            <button onClick={() => { setSwitchPanelAsset({ id: asset.id, name: asset.friendlyName || asset.name }); if (vlans.length === 0) fetchVlans() }}
                              style={{ fontSize: "11px", padding: "2px 7px", borderRadius: "5px", border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", background: "transparent", cursor: "pointer", whiteSpace: "nowrap" }}>
                              Ports{asset.portCount ? ` (${asset.portCount})` : ""}
                            </button>
                          )}
                          <button onClick={() => toggleAssetHistory(asset.id)} style={{ fontSize: "12px", color: loadingAssetHistory[asset.id] ? "var(--color-text-muted)" : "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                            {loadingAssetHistory[asset.id] ? "..." : expandedAssetHistory[asset.id] !== undefined ? "History ▲" : "History"}
                          </button>
                          <button onClick={() => openAssetEdit(asset)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Edit</button>
                        </div>
                      </div>
                      {expandedAssetHistory[asset.id] !== undefined && (
                        <div style={{ padding: "8px 16px 12px", borderTop: "0.5px solid var(--color-border-tertiary)", borderBottom: i < assetsByType[key].length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: "var(--color-background-primary)" }}>
                          {expandedAssetHistory[asset.id]!.length === 0 ? (
                            <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontStyle: "italic" }}>No history recorded yet.</div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                              {expandedAssetHistory[asset.id]!.map((h: any) => (
                                <div key={h.id} style={{ display: "flex", gap: "10px", fontSize: "12px", color: "var(--color-text-secondary)" }}>
                                  <span style={{ color: "var(--color-text-muted)", whiteSpace: "nowrap" }}>{new Date(h.changedAt).toLocaleString()}</span>
                                  <span style={{ fontWeight: 500, color: "var(--color-text-primary)" }}>{h.field}</span>
                                  <span>{h.oldValue ?? "—"} → {h.newValue ?? "—"}</span>
                                  {h.changedBy && <span style={{ color: "var(--color-text-muted)" }}>by {h.changedBy}</span>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}


        {activeTab === "Credentials" && (
          <div style={{ maxWidth: "1100px" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
              <button onClick={() => setShowAddCred(true)} className="btn btn-secondary">Add credential</button>
            </div>

            {showAddCred && (
              <div style={{
                background: "var(--color-background-secondary)",
                border: "0.5px solid var(--color-border-secondary)",
                borderRadius: "10px", padding: "20px", marginBottom: "16px",
              }}>
                <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "16px" }}>New credential</div>
                {[
                  { key: "label", label: "Label", placeholder: "e.g. Router admin, Office WiFi" },
                  { key: "username", label: "Username", placeholder: "" },
                  { key: "password", label: "Password", placeholder: "" },
                  { key: "totp", label: "MFA / TOTP seed (optional)", placeholder: "Base32 secret from authenticator app" },
                  { key: "secureNotes", label: "Secure Notes (encrypted)", placeholder: "Recovery keys, API tokens, config details..." },
                  { key: "url", label: "URL", placeholder: "https://" },
                  { key: "notes", label: "Notes (plaintext)", placeholder: "" },
                ].map(({ key, label, placeholder }) => (
                  <div key={key} style={{ marginBottom: "12px" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                    <input
                      type={key === "password" ? "password" : "text"}
                      value={credForm[key as keyof typeof credForm]}
                      onChange={e => setCredForm(f => ({ ...f, [key]: e.target.value }))}
                      placeholder={placeholder}
                      style={{
                        width: "100%", padding: "8px 12px", fontSize: "14px",
                        border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px",
                        background: "var(--color-background-primary)", color: "var(--color-text-primary)",
                      }}
                    />
                  </div>
                ))}
                {client.people.length > 0 && (
                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Link to person</label>
                    <select value={credForm.userId} onChange={e => {
                      const pid = e.target.value
                      const p = client.people.find(x => x.id === pid)
                      // Linking a person prefills the login username from their UPN/email
                      // when it's still blank — the login is almost always their email.
                      setCredForm(f => ({ ...f, userId: pid, username: f.username || (p ? (p.m365Upn || p.email || "") : "") }))
                    }} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }}>
                      <option value="">None</option>
                      {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                )}
                <div style={{ marginBottom: "12px" }}>
                  <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Expiry date (optional)</label>
                  <input type="date" value={credForm.expiryDate} onChange={e => setCredForm(f => ({ ...f, expiryDate: e.target.value }))}
                    style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }} />
                </div>
                <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
                  <button onClick={saveCred} disabled={savingCred} className="btn btn-primary">{savingCred ? "Saving..." : "Save"}</button>
                  <button onClick={() => setShowAddCred(false)} className="btn btn-ghost">Cancel</button>
                </div>
              </div>
            )}

            <TabFilter value={credSearch} onChange={setCredSearch} placeholder="Search label, username, URL, notes..." matched={filteredCredentials.length} total={credentials.length} />

            {loadingCreds ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : credentials.length === 0 && !showAddCred ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No credentials yet.</div>
            ) : filteredCredentials.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No credentials match your search.</div>
            ) : filteredCredentials.map(cred => {
              const isEditing = editingCredId === cred.id
              const historyOpen = cred.id in expandedCredHistory
              const credHistory = expandedCredHistory[cred.id] ?? []
              const inpStyle = { width: "100%", padding: "7px 10px", fontSize: "13px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "7px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }
              const rot = computeCredRotation(cred)
              const expanded = !!expandedCreds[cred.id] || isEditing
              // Only nag in the row for passwords that HAVE a rotation history;
              // "never rotated" imports are surfaced once per client in Alerts.
              const rowRot = rot.status === "overdue" || rot.status === "dueSoon"
              const toggle = () => setExpandedCreds((e) => ({ ...e, [cred.id]: !e[cred.id] }))
              return (
                <div key={cred.id} id={`cred-${cred.id}`} className={`dh-cred${expanded ? " open" : ""}${highlightCred === cred.id ? " flash" : ""}`}>
                  {/* Compact row — the 90% case: find it, copy, go. */}
                  <div className="dh-cred-row">
                    <button
                      type="button"
                      onClick={() => toggleCredFavorite(cred.id, cred.isFavorite)}
                      title={cred.isFavorite ? "Unpin from Overview" : "Pin to Overview"}
                      aria-label={cred.isFavorite ? "Unpin from Overview" : "Pin to Overview"}
                      className="dh-cred-star"
                      style={{ color: cred.isFavorite ? "#f5b301" : "var(--color-text-muted)" }}
                    >★</button>
                    <button type="button" className="dh-cred-main" onClick={toggle} aria-expanded={expanded}>
                      <span className="dh-cred-label">
                        {cred.label}
                        {!cred.allowTechReveal && !isAdmin && <span className="dh-cred-chip" title="Only admins can reveal this one">ADMIN ONLY</span>}
                        {rowRot && <span className="dh-cred-chip warn" title={rot.title}>{rot.text}</span>}
                      </span>
                      <span className="dh-cred-user">{cred.username || (cred.user?.name ?? "")}</span>
                    </button>
                    <div className="dh-cred-actions">
                      {cred.username && <SecretCopy credId={cred.id} field="username" plainValue={cred.username} label="User" compact />}
                      {cred.hasPassword && <SecretCopy credId={cred.id} field="password" label="Password" compact />}
                      {cred.hasTotp && <SecretCopy credId={cred.id} field="totp" label="2FA" compact />}
                      {cred.url && (
                        <a href={cred.url} target="_blank" rel="noopener noreferrer" className="dh-copy-btn compact" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Open ↗</a>
                      )}
                      <button type="button" onClick={toggle} className="dh-cred-chev" aria-label={expanded ? "Collapse" : "Details"} title={expanded ? "Collapse" : "Details, edit, history"}>
                        {expanded ? "▴" : "▾"}
                      </button>
                    </div>
                  </div>
                  {expanded && (<div className="dh-cred-body">
                  {/* Header */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px", gap: "10px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      {boundSourceTag(cred.dataSource)}
                      {cred.user && (
                        <span onClick={() => { setActiveTab("People"); selectPerson(cred.user.id) }} style={{ fontSize: "11px", color: "var(--color-text-secondary)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "4px", padding: "1px 6px", cursor: "pointer" }}>
                          {cred.user.name}
                        </span>
                      )}
                      {isAdmin ? (
                        <button
                          onClick={() => toggleCredAllowTechReveal(cred.id, cred.allowTechReveal)}
                          title={cred.allowTechReveal
                            ? "Visible to TECH users — click to restrict to ADMIN only"
                            : "Admin-only — click to allow TECH users to reveal"}
                          style={{
                            fontSize: "10px", fontWeight: 600,
                            padding: "1px 6px", borderRadius: "4px",
                            border: "none", cursor: "pointer",
                            background: cred.allowTechReveal
                              ? "rgba(0,212,170,0.14)" : "rgba(148,163,184,0.18)",
                            color: cred.allowTechReveal ? "var(--accent2)" : "var(--muted)",
                          }}
                        >
                          {cred.allowTechReveal ? "TEAM" : "ADMIN"}
                        </button>
                      ) : !cred.allowTechReveal && (
                        <span
                          title="Admin-only credential — ask an admin to reveal"
                          style={{
                            fontSize: "10px", fontWeight: 600,
                            padding: "1px 6px", borderRadius: "4px",
                            background: "rgba(148,163,184,0.18)", color: "var(--muted)",
                          }}
                        >
                          ADMIN
                        </span>
                      )}
                      {rot.text && (
                        <span
                          className={rot.tone === "danger" ? "badge-danger" : rot.tone === "warn" ? "badge-warn" : undefined}
                          title={rot.title}
                          style={rot.tone === "muted"
                            ? { fontSize: "10px", fontWeight: 600, padding: "1px 6px", borderRadius: "4px", background: "rgba(148,163,184,0.14)", color: "var(--muted)" }
                            : undefined}
                        >
                          {rot.text}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>

                      {!isEditing && (
                        <button
                          onClick={() => {
                            setEditingCredId(cred.id)
                            setCredEditForm({ label: cred.label, username: cred.username ?? "", password: "", totp: "", secureNotes: "", url: cred.url ?? "", notes: cred.notes ?? "", userId: cred.user?.id ?? "", expiryDate: cred.expiryDate ? new Date(cred.expiryDate).toISOString().split("T")[0] : "", rotationIntervalDays: cred.rotationIntervalDays ?? "", rotationExempt: !!cred.rotationExempt })
                          }}
                          style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                        >Edit</button>
                      )}
                      <ShareExternallyButton resourceType="credential" resourceId={cred.id} compact label="Share" />
                      {isAdmin && cred.user?.m365Upn && (
                        <button
                          onClick={() => rotateViaGraph(cred.id, cred.user.m365Upn)}
                          title={`Rotate ${cred.user.m365Upn} via Microsoft Graph`}
                          style={{ fontSize: "12px", color: "var(--accent)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                        >Rotate ↻</button>
                      )}
                      {!isEditing && rot.status !== "exempt" && (
                        <button
                          onClick={() => setRotateConfirmCred(cred)}
                          title="Record that this password was rotated out-of-band"
                          style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                        >Mark rotated</button>
                      )}
                      {!isEditing && (rot.status === "overdue" || rot.status === "dueSoon") && (
                        <button
                          onClick={() => snoozeCredRotation(cred.id, 30)}
                          title="Suppress the rotation reminder for 30 days"
                          style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                        >Snooze 30d</button>
                      )}
                      <button onClick={() => deleteCred(cred.id)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Retire</button>
                    </div>
                  </div>

                  {isEditing ? (
                    /* ── Edit form ── */
                    <div>
                      {[
                        { key: "label",    label: "Label",               type: "text"     },
                        { key: "username", label: "Username",             type: "text"     },
                        { key: "password", label: "New password (blank = keep current)", type: "password" },
                        { key: "totp",     label: "TOTP seed (blank = keep current)",    type: "text"     },
                        { key: "secureNotes", label: "Secure Notes (blank = keep current)", type: "text" },
                        { key: "url",      label: "URL",                  type: "text"     },
                        { key: "notes",    label: "Notes",                type: "text"     },
                      ].map(({ key, label, type }) => {
                        // B28: a stored TOTP seed / secure note can now be removed
                        // outright (blank still means "keep current"), via an
                        // explicit sentinel the server treats as a clear.
                        const clearKey = key === "totp" ? "clearTotp" : key === "secureNotes" ? "clearSecureNotes" : null
                        const hasStored = key === "totp" ? cred.hasTotp : key === "secureNotes" ? cred.hasSecureNotes : false
                        const isCleared = clearKey ? !!credEditForm[clearKey] : false
                        return (
                          <div key={key} style={{ marginBottom: "8px" }}>
                            <label style={{ fontSize: "12px", color: "var(--color-text-secondary)", display: "block", marginBottom: "3px" }}>{label}</label>
                            {isCleared ? (
                              <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "7px 10px", border: "0.5px dashed var(--danger)", borderRadius: "7px" }}>
                                <span style={{ fontSize: "12px", color: "var(--danger)" }}>Will be removed on save</span>
                                <button type="button" onClick={() => setCredEditForm((f: any) => ({ ...f, [clearKey!]: false }))} style={{ fontSize: "11px", background: "none", border: "none", color: "var(--color-text-secondary)", cursor: "pointer", padding: 0, textDecoration: "underline" }}>Undo</button>
                              </div>
                            ) : (
                              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                                <input type={type} value={credEditForm[key] ?? ""} onChange={e => setCredEditForm((f: any) => ({ ...f, [key]: e.target.value }))} style={inpStyle} />
                                {clearKey && hasStored && (
                                  <button type="button" title="Remove the stored value on save" onClick={() => setCredEditForm((f: any) => ({ ...f, [clearKey]: true, [key]: "" }))} className="btn btn-danger btn-sm">Remove</button>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                      {client && client.people.length > 0 && (
                        <div style={{ marginBottom: "8px" }}>
                          <label style={{ fontSize: "12px", color: "var(--color-text-secondary)", display: "block", marginBottom: "3px" }}>Linked person</label>
                          <select value={credEditForm.userId ?? ""} onChange={e => setCredEditForm((f: any) => ({ ...f, userId: e.target.value }))} style={inpStyle}>
                            <option value="">None</option>
                            {client.people.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </div>
                      )}
                      <div style={{ marginBottom: "10px" }}>
                        <label style={{ fontSize: "12px", color: "var(--color-text-secondary)", display: "block", marginBottom: "3px" }}>Expiry date</label>
                        <input type="date" value={credEditForm.expiryDate ?? ""} onChange={e => setCredEditForm((f: any) => ({ ...f, expiryDate: e.target.value }))} style={{ ...inpStyle, width: "auto" }} />
                      </div>
                      <div style={{ marginBottom: "10px" }}>
                        <label style={{ fontSize: "12px", color: "var(--color-text-secondary)", display: "block", marginBottom: "3px" }}>Rotation interval (days, blank = default {ROTATION_DEFAULT_DAYS})</label>
                        <input type="number" min={1} max={365} placeholder={String(ROTATION_DEFAULT_DAYS)} value={credEditForm.rotationIntervalDays ?? ""} onChange={e => setCredEditForm((f: any) => ({ ...f, rotationIntervalDays: e.target.value }))} style={{ ...inpStyle, width: "auto" }} />
                      </div>
                      {isAdmin && (
                        <label style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", fontSize: "12px", color: "var(--color-text-secondary)", cursor: "pointer" }}>
                          <input type="checkbox" checked={!!credEditForm.rotationExempt} onChange={e => setCredEditForm((f: any) => ({ ...f, rotationExempt: e.target.checked }))} />
                          Exempt from rotation reminders (service / vendor-managed / break-glass)
                        </label>
                      )}
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button onClick={() => updateCred(cred.id)} disabled={savingCredEdit} className="btn btn-primary">
                          {savingCredEdit ? "Saving..." : "Save"}
                        </button>
                        <button onClick={() => setEditingCredId(null)} className="btn btn-ghost">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    /* ── View mode ── */
                    <>
                      {cred.username && (
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                          <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", width: "80px" }}>Username</span>
                          <span style={{ fontSize: "13px", fontFamily: "monospace" }}>{cred.username}</span>
                          <button
                            onClick={() => { navigator.clipboard.writeText(cred.username); flashCopied(cred.id, "username") }}
                            style={{ fontSize: "11px", color: copiedCreds[cred.id] === "username" ? "var(--accent2)" : "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                          >{copiedCreds[cred.id] === "username" ? "Copied!" : "Copy"}</button>
                        </div>
                      )}
                      {cred.hasPassword && (
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                          <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", width: "80px" }}>Password</span>
                          <span style={{ fontSize: "13px", fontFamily: "monospace" }}>{revealedPasswords[cred.id] ?? "••••••••••••"}</span>
                          <button
                            onClick={() => copyPassword(cred.id)}
                            style={{ fontSize: "11px", color: copiedCreds[cred.id] === "password" ? "var(--accent2)" : "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                          >{copiedCreds[cred.id] === "password" ? "Copied!" : "Copy"}</button>
                          <button onClick={() => revealPassword(cred.id)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>{revealedPasswords[cred.id] ? "Hide" : "Show"}</button>
                          <button onClick={() => checkBreach(cred.id)} disabled={breachStatus[cred.id]?.checking} style={{ fontSize: "11px", background: "none", border: "none", cursor: "pointer", padding: 0, color: breachStatus[cred.id]?.count === 0 ? "var(--accent2)" : breachStatus[cred.id]?.count > 0 ? "var(--danger)" : "var(--color-text-muted)" }}>
                            {breachStatus[cred.id]?.checking ? "Checking..." : breachStatus[cred.id]?.count === 0 ? "Safe" : breachStatus[cred.id]?.count > 0 ? `Breached (${breachStatus[cred.id].count.toLocaleString()}x)` : "Breach check"}
                          </button>
                        </div>
                      )}
                      {cred.hasTotp && (
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                          <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", width: "80px" }}>MFA</span>
                          {revealedTotps[cred.id] ? (
                            <>
                              <span style={{ fontSize: "15px", fontFamily: "monospace", fontWeight: 700, letterSpacing: "3px", color: totpSecondsLeft <= 5 ? "var(--warn)" : "var(--accent2)" }}>{revealedTotps[cred.id].code}</span>
                              <span style={{ fontSize: "11px", color: totpSecondsLeft <= 5 ? "var(--warn)" : "var(--color-text-muted)", fontFamily: "monospace", minWidth: "28px" }}>{totpSecondsLeft}s</span>
                              <span style={{ fontSize: "11px", color: "var(--color-text-muted)", fontFamily: "monospace" }}>· {revealedTotps[cred.id].seed}</span>
                              <button
                                onClick={() => copyTotpCode(cred.id)}
                                style={{ fontSize: "11px", color: copiedCreds[cred.id] === "totp" ? "var(--accent2)" : "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                              >{copiedCreds[cred.id] === "totp" ? "Copied!" : "Copy"}</button>
                              <button onClick={() => revealTotp(cred.id)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Hide</button>
                            </>
                          ) : (
                            <>
                              <span style={{ fontSize: "13px", fontFamily: "monospace", letterSpacing: "3px" }}>••••••</span>
                              <button
                                onClick={() => copyTotpCode(cred.id)}
                                style={{ fontSize: "11px", color: copiedCreds[cred.id] === "totp" ? "var(--accent2)" : "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                              >{copiedCreds[cred.id] === "totp" ? "Copied!" : "Copy code"}</button>
                              <button onClick={() => revealTotp(cred.id)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Show</button>
                            </>
                          )}
                        </div>
                      )}
                      {cred.url && (
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                          <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", width: "80px" }}>URL</span>
                          <a href={cred.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: "13px", color: "var(--color-text-primary)" }}>{cred.url}</a>
                        </div>
                      )}
                      {cred.hasSecureNotes && (
                        <div style={{ marginBottom: "4px" }}>
                          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                            <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", width: "80px" }}>Secure Notes</span>
                            {revealedSecureNotes[cred.id] ? (
                              <button onClick={() => revealSecureNotes(cred.id)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Hide</button>
                            ) : (
                              <button onClick={() => revealSecureNotes(cred.id)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Show</button>
                            )}
                            {revealedSecureNotes[cred.id] && (
                              <button
                                onClick={() => { navigator.clipboard.writeText(revealedSecureNotes[cred.id]); flashCopied(cred.id, "secureNotes") }}
                                style={{ fontSize: "11px", color: copiedCreds[cred.id] === "secureNotes" ? "var(--accent2)" : "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                              >{copiedCreds[cred.id] === "secureNotes" ? "Copied!" : "Copy"}</button>
                            )}
                          </div>
                          {revealedSecureNotes[cred.id] && (
                            <div style={{ marginTop: "4px", marginLeft: "88px", padding: "8px 10px", borderRadius: "6px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", fontSize: "12px", fontFamily: "monospace", whiteSpace: "pre-wrap", color: "var(--color-text-primary)", wordBreak: "break-word" }}>
                              {revealedSecureNotes[cred.id]}
                            </div>
                          )}
                        </div>
                      )}
                      {cred.notes && (
                        <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", marginTop: "8px", borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: "8px" }}>{cred.notes}</div>
                      )}

                      {/* Reverse links */}
                      <CredentialReferences credentialId={cred.id} />

                      {/* History */}
                      <div style={{ marginTop: "10px", borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: "8px" }}>
                        <button
                          onClick={() => toggleCredHistory(cred.id)}
                          style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                        >
                          {historyOpen ? "Hide history" : "History"}
                        </button>
                        {historyOpen && (
                          <div style={{ marginTop: "8px" }}>
                            {loadingCredHistory[cred.id] ? (
                              <div style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>Loading...</div>
                            ) : credHistory.length === 0 ? (
                              <div style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>No history recorded yet.</div>
                            ) : credHistory.map((h: any) => (
                              <div key={h.id} style={{ display: "flex", gap: "12px", padding: "4px 0", borderBottom: "0.5px solid var(--color-border-tertiary)", alignItems: "baseline" }}>
                                <span style={{ fontSize: "11px", color: "var(--color-text-muted)", flexShrink: 0, width: "130px" }}>
                                  {new Date(h.changedAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                                </span>
                                <span style={{ fontSize: "11px", color: "var(--color-text-secondary)", flexShrink: 0, width: "100px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.changedBy ?? "unknown"}</span>
                                <span style={{ fontSize: "12px", color: h.field === "reveal" ? "var(--color-text-secondary)" : "var(--color-text-primary)" }}>
                                  {h.field === "reveal"
                                    ? `👁 revealed${h.newValue ? ` (${h.newValue})` : ""}`
                                    : h.field === "password"
                                    ? "password rotated"
                                    : h.field === "rotation"
                                    ? "marked rotated"
                                    : `${h.field}: ${h.oldValue ?? "—"} → ${h.newValue ?? "—"}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  </div>)}
                </div>
              )
            })}
            {/* Mark-rotated confirm — bottom sheet on mobile, centered modal on desktop */}
            <Sheet
              open={!!rotateConfirmCred}
              onClose={() => { if (!markingRotated) setRotateConfirmCred(null) }}
              title="Mark rotated"
              footer={
                <>
                  <button className="btn btn-ghost" onClick={() => setRotateConfirmCred(null)} disabled={markingRotated}>Cancel</button>
                  <button className="btn btn-primary" onClick={() => rotateConfirmCred && markCredRotated(rotateConfirmCred.id)} disabled={markingRotated}>
                    {markingRotated ? "Saving..." : "Mark rotated"}
                  </button>
                </>
              }
            >
              <div style={{ fontSize: "14px", color: "var(--color-text-primary)", lineHeight: 1.5 }}>
                Record that <strong>{rotateConfirmCred?.label}</strong> was rotated just now?
              </div>
              <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "10px", lineHeight: 1.5 }}>
                This resets the rotation clock (stamps “last rotated” to today) and clears any snooze. It does not change the stored password — use it after you rotate a password out-of-band.
              </div>
            </Sheet>
          </div>
        )}

        {activeTab === "Licenses" && (
          <div style={{ maxWidth: "900px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <button onClick={() => { const next = !showArchivedLicenses; setShowArchivedLicenses(next); fetchLicenses(next) }} style={{ fontSize: "13px", padding: "6px 12px", borderRadius: "8px", border: "0.5px solid var(--color-border-secondary)", background: showArchivedLicenses ? "rgba(61,111,255,0.1)" : "transparent", cursor: "pointer", color: showArchivedLicenses ? "var(--accent)" : "var(--color-text-secondary)" }}>
                {showArchivedLicenses ? "Hide archived" : "Show archived"}
              </button>
              <button onClick={() => setShowAddLicense(true)} className="btn btn-secondary">Add license</button>
            </div>
            {showAddLicense && (
              <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "10px", padding: "20px", marginBottom: "16px" }}>
                <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "16px" }}>New license</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Name *</label>
                    <input value={licenseForm.name} onChange={e => setLicenseForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Microsoft 365 Business"
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor</label>
                    <select value={licenseForm.vendorId} onChange={e => setLicenseForm(f => ({ ...f, vendorId: e.target.value, vendor: e.target.value ? "" : f.vendor }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">— pick a vendor or type one below —</option>
                      {vendorsList.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  {!licenseForm.vendorId && (
                    <div>
                      <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor (not in list)</label>
                      <input value={licenseForm.vendor} onChange={e => setLicenseForm(f => ({ ...f, vendor: e.target.value }))} placeholder="Free-text fallback"
                        style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                    </div>
                  )}
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>License key</label>
                    <input value={licenseForm.licenseKey} onChange={e => setLicenseForm(f => ({ ...f, licenseKey: e.target.value }))} placeholder="Will be encrypted"
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Total seats</label>
                    <input value={licenseForm.seats} onChange={e => setLicenseForm(f => ({ ...f, seats: e.target.value }))} placeholder="e.g. 25"
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Cost ($/mo)</label>
                    <input value={licenseForm.cost} onChange={e => setLicenseForm(f => ({ ...f, cost: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Purchase date</label>
                    <input type="date" value={licenseForm.purchaseDate} onChange={e => setLicenseForm(f => ({ ...f, purchaseDate: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Expiry date</label>
                    <input type="date" value={licenseForm.expiryDate} onChange={e => setLicenseForm(f => ({ ...f, expiryDate: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Renewal date</label>
                    <input type="date" value={licenseForm.renewalDate} onChange={e => setLicenseForm(f => ({ ...f, renewalDate: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Person</label>
                    <select value={licenseForm.personId} onChange={e => setLicenseForm(f => ({ ...f, personId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">Unassigned</option>
                      {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Notes</label>
                    <input value={licenseForm.notes} onChange={e => setLicenseForm(f => ({ ...f, notes: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={saveLicense} disabled={savingLicense} className="btn btn-primary">{savingLicense ? "Saving..." : "Save"}</button>
                  <button onClick={() => setShowAddLicense(false)} className="btn btn-ghost">Cancel</button>
                </div>
              </div>
            )}
            <TabFilter value={licenseSearch} onChange={setLicenseSearch} placeholder="Search name, vendor, notes..." matched={filteredLicenses.length} total={licenses.length} />

            {loadingLicenses ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : licenses.length === 0 && !showAddLicense ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No licenses yet.</div>
            ) : filteredLicenses.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No licenses match your search.</div>
            ) : (
              <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", overflow: "hidden" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1.5fr 120px 80px 100px 100px 80px", padding: "10px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                  {["Name", "Vendor", "Seats", "Expiry", "Renewal", ""].map(h => (
                    <div key={h} style={{ fontSize: "12px", fontWeight: 500, color: "var(--color-text-secondary)" }}>{h}</div>
                  ))}
                </div>
                {filteredLicenses.map((lic, i) => editingLicense === lic.id ? (
                  <div key={lic.id} style={{ padding: "14px 16px", borderBottom: i < filteredLicenses.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: "var(--color-background-primary)" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                      {[
                        { key: "name", label: "Name" },
                        { key: "seats", label: "Total seats" },
                        { key: "cost", label: "Cost ($/mo)" }, { key: "purchaseDate", label: "Purchase date", type: "date" },
                        { key: "expiryDate", label: "Expiry", type: "date" }, { key: "renewalDate", label: "Renewal", type: "date" },
                      ].map(({ key, label, type }) => (
                        <div key={key}>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                          <input type={type ?? "text"} value={licenseEditForm[key] ?? ""} onChange={e => setLicenseEditForm((f: any) => ({ ...f, [key]: e.target.value }))}
                            style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                        </div>
                      ))}
                      <div>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor</label>
                        <select value={licenseEditForm.vendorId ?? ""} onChange={e => setLicenseEditForm((f: any) => ({ ...f, vendorId: e.target.value, vendor: e.target.value ? "" : f.vendor }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                          <option value="">— pick a vendor or type one below —</option>
                          {vendorsList.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                        </select>
                      </div>
                      {!licenseEditForm.vendorId && (
                        <div>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor (not in list)</label>
                          <input value={licenseEditForm.vendor ?? ""} onChange={e => setLicenseEditForm((f: any) => ({ ...f, vendor: e.target.value }))} placeholder="Free-text fallback"
                            style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                        </div>
                      )}
                      <div>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Person</label>
                        <select value={licenseEditForm.personId ?? ""} onChange={e => setLicenseEditForm((f: any) => ({ ...f, personId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                          <option value="">Unassigned</option>
                          {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>
                      <div style={{ gridColumn: "1 / -1" }}>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>License key (leave blank to keep existing)</label>
                        <input value={licenseEditForm.newLicenseKey ?? ""} onChange={e => setLicenseEditForm((f: any) => ({ ...f, newLicenseKey: e.target.value, licenseKey: e.target.value }))} placeholder="Enter new key to replace..."
                          style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                      </div>
                      <div style={{ gridColumn: "1 / -1" }}>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Notes</label>
                        <input value={licenseEditForm.notes ?? ""} onChange={e => setLicenseEditForm((f: any) => ({ ...f, notes: e.target.value }))}
                          style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button onClick={() => updateLicense(lic.id)} className="btn btn-primary">Save</button>
                      <button onClick={() => setEditingLicense(null)} className="btn btn-ghost">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div key={lic.id} style={{ padding: "12px 16px", borderBottom: i < filteredLicenses.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: lic.isActive ? "var(--color-background-primary)" : "var(--color-background-secondary)", opacity: lic.isActive ? 1 : 0.65 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1.5fr 120px 80px 100px 100px 80px", alignItems: "center", marginBottom: lic.licenseKey ? "8px" : 0 }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span style={{ fontSize: "14px", fontWeight: 500 }}>{lic.name}</span>
                          {!lic.isActive && <span style={{ fontSize: "10px", padding: "1px 5px", borderRadius: "4px", background: "var(--card)", color: "var(--muted)" }}>archived</span>}
                          {boundSourceTag(lic.dataSource, null, lic.pax8Id)}
                        </div>
                        {lic.notes && <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "2px" }}>{lic.notes}</div>}
                      </div>
                      <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                        {lic.vendorRef?.name ?? lic.vendor ?? "—"}
                        {vendorSupportChip(lic.vendorRef)}
                      </div>
                      <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                        {lic.seats ? `${lic._count?.seatAssignments ?? 0}/${lic.seats}` : "—"}
                      </div>
                      <div style={{ fontSize: "13px", color: lic.expiryDate && new Date(lic.expiryDate) < new Date() ? "var(--color-text-danger)" : "var(--color-text-secondary)" }}>
                        {lic.expiryDate ? new Date(lic.expiryDate).toLocaleDateString() : "—"}
                      </div>
                      <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>{lic.renewalDate ? new Date(lic.renewalDate).toLocaleDateString() : "—"}</div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        {lic.isActive ? (
                          <>
                            <button onClick={() => { setEditingLicense(lic.id); setLicenseEditForm({ ...lic, expiryDate: lic.expiryDate ? lic.expiryDate.slice(0, 10) : "", renewalDate: lic.renewalDate ? lic.renewalDate.slice(0, 10) : "", purchaseDate: lic.purchaseDate ? lic.purchaseDate.slice(0, 10) : "", vendorId: lic.vendorRef?.id ?? "", personId: lic.person?.id ?? lic.person?.id ?? "", newLicenseKey: "" }) }} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Edit</button>
                            <button onClick={() => deleteLicense(lic.id)} style={{ fontSize: "12px", color: "var(--color-text-danger)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Archive</button>
                          </>
                        ) : (
                          <button onClick={() => restoreLicense(lic.id)} style={{ fontSize: "12px", color: "var(--accent2)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Restore</button>
                        )}
                      </div>
                    </div>
                    <LicenseSeats
                      licenseId={lic.id}
                      totalSeats={lic.seats ?? null}
                      initialAssigned={lic._count?.seatAssignments ?? 0}
                      people={client.people}
                      assets={assets.map((a: any) => ({ id: a.id, name: a.name, friendlyName: a.friendlyName ?? null }))}
                    />
                    {lic.licenseKey && (
                      <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "6px" }}>
                        <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", width: "80px" }}>License key</span>
                        <span style={{ fontSize: "13px", fontFamily: "monospace", color: "var(--color-text-primary)" }}>
                          {revealedLicenseKeys[lic.id] !== undefined ? (revealedLicenseKeys[lic.id] || "(empty)") : "••••••••••••"}
                        </span>
                        <button onClick={() => revealLicenseKey(lic.id)} disabled={revealingKey === lic.id} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                          {revealingKey === lic.id ? "..." : revealedLicenseKeys[lic.id] !== undefined ? "Hide" : "Reveal"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "Subscriptions" && (
          <div style={{ maxWidth: "960px" }}>
            <TabFilter value={subSearch} onChange={setSubSearch} placeholder="Search product, vendor, status..." matched={filteredSubscriptions.length} total={subscriptions.length} />

            {loadingSubscriptions ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : subscriptions.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No Pax8 subscriptions synced yet. Configure Pax8 in Settings and run a sync.</div>
            ) : filteredSubscriptions.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No subscriptions match your search.</div>
            ) : (
              <>
                {/* Group by vendor */}
                {(() => {
                  const byVendor: Record<string, any[]> = {}
                  for (const sub of filteredSubscriptions) {
                    const v = sub.vendor ?? "Other"
                    if (!byVendor[v]) byVendor[v] = []
                    byVendor[v].push(sub)
                  }
                  return Object.entries(byVendor).sort(([a], [b]) => a.localeCompare(b)).map(([vendor, subs]) => (
                    <div key={vendor} style={{ marginBottom: "24px" }}>
                      <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--color-text-secondary)", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>{vendor}</div>
                      <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", overflow: "hidden" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1.5fr 100px 70px 90px 110px 160px", padding: "9px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                          {["Product", "Status", "Qty", "$/mo", "Renewal", "Assigned To"].map(h => (
                            <div key={h} style={{ fontSize: "11px", fontWeight: 500, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{h}</div>
                          ))}
                        </div>
                        {subs.map((sub, i) => {
                          const statusColor = sub.status === "Active" ? "var(--accent2)"
                            : sub.status === "Suspended" ? "var(--warn)"
                            : sub.status === "Trial" ? "var(--accent)"
                            : "var(--muted)"
                          return (
                            <div key={sub.id} style={{ display: "grid", gridTemplateColumns: "1.5fr 100px 70px 90px 110px 160px", padding: "11px 16px", borderBottom: i < subs.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: "var(--color-background-primary)", alignItems: "center" }}>
                              <div>
                                <div style={{ fontSize: "14px", fontWeight: 500 }}>{sub.name}</div>
                                {sub.billingTerm && <div style={{ fontSize: "11px", color: "var(--color-text-muted)", marginTop: "2px" }}>{sub.billingTerm}</div>}
                              </div>
                              <div>
                                <span style={{ fontSize: "11px", padding: "2px 7px", borderRadius: "4px", background: `${statusColor}18`, color: statusColor, fontWeight: 500 }}>
                                  {sub.status ?? "—"}
                                </span>
                              </div>
                              <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>{sub.seats ?? "—"}</div>
                              <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                                {sub.cost != null ? `$${sub.cost.toFixed(2)}` : "—"}
                              </div>
                              <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                                {sub.renewalDate ? new Date(sub.renewalDate).toLocaleDateString() : "—"}
                              </div>
                              <div>
                                <select
                                  value={sub.person?.id ?? ""}
                                  onChange={e => assignSubUser(sub.id, e.target.value)}
                                  disabled={assigningSubUser === sub.id}
                                  style={{ width: "100%", fontSize: "12px", padding: "4px 8px", borderRadius: "6px", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", cursor: "pointer" }}
                                >
                                  <option value="">Unassigned</option>
                                  {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))
                })()}
                <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "8px" }}>
                  {filteredSubscriptions.length} subscription{filteredSubscriptions.length !== 1 ? "s" : ""} · Total $/mo: ${filteredSubscriptions.reduce((s, l) => s + (l.cost ?? 0), 0).toFixed(2)}
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "Applications" && (
          <div style={{ maxWidth: "800px" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
              <button onClick={() => setShowAddApp(true)} className="btn btn-secondary">Add application</button>
            </div>
            {showAddApp && (
              <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "10px", padding: "20px", marginBottom: "16px" }}>
                <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "16px" }}>New application</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  {[
                    { key: "name", label: "Name *", placeholder: "e.g. AutoCAD" },
                    { key: "version", label: "Version", placeholder: "" },
                    { key: "supportUrl", label: "Support URL", placeholder: "https://" },
                    { key: "notes", label: "Notes", placeholder: "" },
                  ].map(({ key, label, placeholder }) => (
                    <div key={key} style={key === "notes" || key === "supportUrl" ? { gridColumn: "1 / -1" } : {}}>
                      <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                      <input value={appForm[key as keyof typeof appForm] as string} onChange={e => setAppForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
                        style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" }} />
                    </div>
                  ))}
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor</label>
                    <select value={appForm.vendorId} onChange={e => setAppForm(f => ({ ...f, vendorId: e.target.value, vendor: e.target.value ? "" : f.vendor }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">— pick a vendor or type one below —</option>
                      {vendorsList.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  {!appForm.vendorId && (
                    <div>
                      <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor (not in list)</label>
                      <input value={appForm.vendor} onChange={e => setAppForm(f => ({ ...f, vendor: e.target.value }))} placeholder="e.g. Autodesk"
                        style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                    </div>
                  )}
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Person</label>
                    <select value={appForm.personId} onChange={e => setAppForm(f => ({ ...f, personId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">Unassigned</option>
                      {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Total seats</label>
                    <input type="number" value={appForm.totalSeats} onChange={e => setAppForm(f => ({ ...f, totalSeats: e.target.value }))} placeholder="e.g. 25" style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "8px", paddingTop: "4px" }}>
                    <input type="checkbox" id="appIsLob" checked={appForm.isLob} onChange={e => setAppForm(f => ({ ...f, isLob: e.target.checked }))} />
                    <label htmlFor="appIsLob" style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>Line-of-business app (document how to reach it)</label>
                  </div>
                  {appForm.isLob && (
                    <>
                      <div>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Access type</label>
                        <select value={appForm.accessType} onChange={e => setAppForm(f => ({ ...f, accessType: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                          <option value="">— none —</option>
                          <option value="rdp">RDP / Remote Desktop</option>
                          <option value="url">Web URL</option>
                        </select>
                      </div>
                      {appForm.accessType === "url" && (
                        <div>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>App URL</label>
                          <input value={appForm.appUrl} onChange={e => setAppForm(f => ({ ...f, appUrl: e.target.value }))} placeholder="https://" style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                        </div>
                      )}
                      {appForm.accessType === "rdp" && (
                        <>
                          <div><label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>RDP host</label><input value={appForm.rdpHost} onChange={e => setAppForm(f => ({ ...f, rdpHost: e.target.value }))} placeholder="server / IP" style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} /></div>
                          <div><label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>RDP port</label><input type="number" value={appForm.rdpPort} onChange={e => setAppForm(f => ({ ...f, rdpPort: e.target.value }))} placeholder="3389" style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} /></div>
                          <div><label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>RD Gateway</label><input value={appForm.rdpGateway} onChange={e => setAppForm(f => ({ ...f, rdpGateway: e.target.value }))} placeholder="optional" style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} /></div>
                        </>
                      )}
                    </>
                  )}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={saveApp} disabled={savingApp} className="btn btn-primary">{savingApp ? "Saving..." : "Save"}</button>
                  <button onClick={() => setShowAddApp(false)} className="btn btn-ghost">Cancel</button>
                </div>
              </div>
            )}
            <TabFilter value={appSearch} onChange={setAppSearch} placeholder="Search name, vendor, version..." matched={filteredApplications.length} total={applications.length} />

            {loadingApps ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : applications.length === 0 && !showAddApp ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No applications yet.</div>
            ) : filteredApplications.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No applications match your search.</div>
            ) : (
              <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", overflow: "hidden" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 100px 140px 80px", padding: "10px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                  {["Name", "Vendor", "Version", "User", ""].map(h => (
                    <div key={h} style={{ fontSize: "12px", fontWeight: 500, color: "var(--color-text-secondary)" }}>{h}</div>
                  ))}
                </div>
                {filteredApplications.map((app, i) => editingApp === app.id ? (
                  <div key={app.id} style={{ padding: "14px 16px", borderBottom: i < filteredApplications.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: "var(--color-background-primary)" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                      {[
                        { key: "name", label: "Name" },
                        { key: "version", label: "Version" }, { key: "supportUrl", label: "Support URL" },
                        { key: "notes", label: "Notes" },
                      ].map(({ key, label }) => (
                        <div key={key} style={key === "notes" || key === "supportUrl" ? { gridColumn: "1 / -1" } : {}}>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                          <input value={appEditForm[key] ?? ""} onChange={e => setAppEditForm((f: any) => ({ ...f, [key]: e.target.value }))}
                            style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                        </div>
                      ))}
                      <div>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor</label>
                        <select value={appEditForm.vendorId ?? ""} onChange={e => setAppEditForm((f: any) => ({ ...f, vendorId: e.target.value, vendor: e.target.value ? "" : f.vendor }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                          <option value="">— pick a vendor or type one below —</option>
                          {vendorsList.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                        </select>
                      </div>
                      {!appEditForm.vendorId && (
                        <div>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Vendor (not in list)</label>
                          <input value={appEditForm.vendor ?? ""} onChange={e => setAppEditForm((f: any) => ({ ...f, vendor: e.target.value }))} placeholder="Free-text fallback"
                            style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                        </div>
                      )}
                      <div>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Person</label>
                        <select value={appEditForm.personId ?? ""} onChange={e => setAppEditForm((f: any) => ({ ...f, personId: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                          <option value="">Unassigned</option>
                          {client.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button onClick={() => updateApp(app.id)} className="btn btn-primary">Save</button>
                      <button onClick={() => setEditingApp(null)} className="btn btn-ghost">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div key={app.id} style={{ display: "grid", gridTemplateColumns: "1fr 140px 100px 140px 80px", padding: "12px 16px", borderBottom: i < filteredApplications.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none", background: "var(--color-background-primary)", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: "14px", fontWeight: 500, display: "flex", alignItems: "center", gap: "6px" }}>
                        {app.name}
                        {app.isLob && <span style={{ fontSize: "10px", padding: "1px 5px", borderRadius: "3px", background: "rgba(139,92,246,0.15)", color: "#a78bfa", fontWeight: 600 }}>LOB</span>}
                      </div>
                      {app.notes && <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "2px" }}>{app.notes}</div>}
                      {app.isLob && (app.accessType === "url" ? app.appUrl : app.rdpHost) && (
                        <div style={{ fontSize: "11px", color: "var(--color-text-muted)", marginTop: "2px", fontFamily: "monospace" }}>
                          {app.accessType === "url" ? <a href={app.appUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-accent)", textDecoration: "none" }}>{app.appUrl}</a> : `RDP ${app.rdpHost}${app.rdpPort ? `:${app.rdpPort}` : ""}`}
                        </div>
                      )}
                      {(app.totalSeats != null || (app._count?.seatAssignments ?? 0) > 0) && (
                        <AppSeats applicationId={app.id} totalSeats={app.totalSeats ?? null} initialAssigned={app._count?.seatAssignments ?? 0} people={client.people} />
                      )}
                    </div>
                    <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                      {app.vendorRef?.name ?? app.vendor ?? "—"}
                      {vendorSupportChip(app.vendorRef)}
                    </div>
                    <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", fontFamily: "monospace" }}>{app.version ?? "—"}</div>
                    <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>{app.person?.name ?? "—"}</div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button onClick={() => { setEditingApp(app.id); setAppEditForm({ ...app, personId: app.person?.id ?? "", vendorId: app.vendorId ?? app.vendorRef?.id ?? "" }) }} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Edit</button>
                      <button onClick={() => deleteApp(app.id)} style={{ fontSize: "12px", color: "var(--color-text-danger)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "Vendors" && (
          <div style={{ maxWidth: "920px" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
              <button onClick={() => { setShowAddVendor(v => !v); setVendorMode("existing") }} style={{ fontSize: "13px", padding: "6px 16px", borderRadius: "8px", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", cursor: "pointer", color: "var(--color-text-secondary)" }}>
                {showAddVendor ? "Cancel" : "+ Add Vendor"}
              </button>
            </div>
            {showAddVendor && (
              <div style={{ marginBottom: "16px", padding: "16px", background: "var(--color-background-primary)", borderRadius: "10px", border: "0.5px solid var(--color-border-secondary)" }}>
                <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                  <button onClick={() => setVendorMode("existing")} style={{ fontSize: "12px", padding: "4px 12px", borderRadius: "6px", border: vendorMode === "existing" ? "none" : "0.5px solid var(--color-border-secondary)", background: vendorMode === "existing" ? "var(--color-text-primary)" : "transparent", color: vendorMode === "existing" ? "var(--color-background-primary)" : "var(--color-text-secondary)", cursor: "pointer" }}>
                    Associate Existing
                  </button>
                  <button onClick={() => setVendorMode("new")} style={{ fontSize: "12px", padding: "4px 12px", borderRadius: "6px", border: vendorMode === "new" ? "none" : "0.5px solid var(--color-border-secondary)", background: vendorMode === "new" ? "var(--color-text-primary)" : "transparent", color: vendorMode === "new" ? "var(--color-background-primary)" : "var(--color-text-secondary)", cursor: "pointer" }}>
                    Create New
                  </button>
                </div>
                {vendorMode === "existing" ? (
                  <>
                    <div style={{ marginBottom: "8px" }}>
                      <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Select vendor</label>
                      <select value={selectedVendorId} onChange={e => setSelectedVendorId(e.target.value)} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                        <option value="">Choose a vendor...</option>
                        {vendorsList.filter(v => !clientVendors.some(cv => cv.id === v.id)).map(v => (
                          <option key={v.id} value={v.id}>{v.name}</option>
                        ))}
                      </select>
                    </div>
                    <button onClick={addClientVendor} disabled={!selectedVendorId} className="btn btn-primary" style={{ opacity: selectedVendorId ? 1 : 0.4 }}>
                      Associate
                    </button>
                  </>
                ) : (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                      {[
                        { key: "name", label: "Vendor Name *", placeholder: "e.g. Microsoft, Comcast" },
                        { key: "website", label: "Website", placeholder: "https://..." },
                        { key: "portalUrl", label: "Portal URL", placeholder: "https://portal..." },
                        { key: "supportPhone", label: "Support Phone", placeholder: "" },
                        { key: "supportEmail", label: "Support Email", placeholder: "" },
                        { key: "supportUrl", label: "Support URL", placeholder: "https://support..." },
                        { key: "accountNumber", label: "Account Number", placeholder: "" },
                      ].map(({ key, label, placeholder }) => (
                        <div key={key}>
                          <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                          <input value={(newVendorForm as any)[key]} onChange={e => setNewVendorForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
                            style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                        </div>
                      ))}
                      <div>
                        <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Category</label>
                        <select value={newVendorForm.category} onChange={e => setNewVendorForm(f => ({ ...f, category: e.target.value }))} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                          {["ISP", "SOFTWARE", "HARDWARE", "TELECOM", "CLOUD", "SECURITY", "SERVICES", "OTHER"].map(c => (
                            <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div style={{ marginBottom: "10px" }}>
                      <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Notes</label>
                      <textarea value={newVendorForm.notes} onChange={e => setNewVendorForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                        style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const, resize: "vertical" }} />
                    </div>
                    <button onClick={createAndAssociateVendor} disabled={savingVendor || !newVendorForm.name.trim()} className="btn btn-primary" style={{ opacity: savingVendor || !newVendorForm.name.trim() ? 0.4 : 1 }}>
                      {savingVendor ? "Creating..." : "Create & Associate"}
                    </button>
                  </>
                )}
              </div>
            )}
            <TabFilter value={vendorSearch} onChange={setVendorSearch} placeholder="Search name, category, notes..." matched={filteredClientVendors.length} total={clientVendors.length} />

            {loadingVendors ? (
              <div style={{ fontSize: "13px", color: "var(--color-text-muted)", padding: "20px 0" }}>Loading vendors...</div>
            ) : clientVendors.length === 0 ? (
              <div style={{ fontSize: "13px", color: "var(--color-text-muted)", padding: "20px 0", textAlign: "center" }}>No vendors associated with this client yet.</div>
            ) : filteredClientVendors.length === 0 ? (
              <div style={{ fontSize: "13px", color: "var(--color-text-muted)", padding: "20px 0", textAlign: "center" }}>No vendors match your search.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {filteredClientVendors.map((v: any) => (
                  <div key={v.id} style={{ background: "var(--color-background-primary)", borderRadius: "10px", border: "0.5px solid var(--color-border-secondary)", overflow: "hidden" }}>
                    <div onClick={() => setExpandedVendor(expandedVendor === v.id ? null : v.id)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", cursor: "pointer" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <a href={`/vendors/${v.id}`} onClick={e => e.stopPropagation()} style={{ fontSize: "14px", fontWeight: 500, color: "var(--color-accent, var(--accent))", textDecoration: "none" }}>{v.name}</a>
                        <span style={{ fontSize: "11px", padding: "2px 8px", borderRadius: "4px", background: "var(--color-background-hover)", color: "var(--color-text-muted)" }}>{v.category?.toLowerCase()}</span>
                        {v._count?.licenses > 0 && <span style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>{v._count.licenses} license{v._count.licenses !== 1 ? "s" : ""}</span>}
                        {v._count?.applications > 0 && <span style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>{v._count.applications} app{v._count.applications !== 1 ? "s" : ""}</span>}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "12px", color: "var(--color-text-muted)" }}>{expandedVendor === v.id ? "▾" : "▸"}</span>
                        <button onClick={(e) => { e.stopPropagation(); removeClientVendor(v.id) }} style={{ fontSize: "11px", background: "none", border: "none", cursor: "pointer", color: "var(--color-text-danger, var(--danger))", padding: "2px 4px" }}>Remove</button>
                      </div>
                    </div>
                    {expandedVendor === v.id && (
                      <div style={{ padding: "0 16px 14px", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", paddingTop: "12px", fontSize: "13px" }}>
                          {v.website && <div><span style={{ color: "var(--color-text-muted)" }}>Website: </span><a href={v.website.startsWith("http") ? v.website : `https://${v.website}`} target="_blank" rel="noopener" style={{ color: "var(--color-accent, var(--accent))" }}>{v.website}</a></div>}
                          {v.portalUrl && <div><span style={{ color: "var(--color-text-muted)" }}>Portal: </span><a href={v.portalUrl.startsWith("http") ? v.portalUrl : `https://${v.portalUrl}`} target="_blank" rel="noopener" style={{ color: "var(--color-accent, var(--accent))" }}>{v.portalUrl}</a></div>}
                          {v.supportPhone && <div><span style={{ color: "var(--color-text-muted)" }}>Support: </span>{v.supportPhone}</div>}
                          {v.supportEmail && <div><span style={{ color: "var(--color-text-muted)" }}>Email: </span><a href={`mailto:${v.supportEmail}`} style={{ color: "var(--color-accent, var(--accent))" }}>{v.supportEmail}</a></div>}
                          {v.supportUrl && <div><span style={{ color: "var(--color-text-muted)" }}>Support URL: </span><a href={v.supportUrl.startsWith("http") ? v.supportUrl : `https://${v.supportUrl}`} target="_blank" rel="noopener" style={{ color: "var(--color-accent, var(--accent))" }}>{v.supportUrl}</a></div>}
                          {v.accountNumber && <div><span style={{ color: "var(--color-text-muted)" }}>Account #: </span><span style={{ fontFamily: "monospace" }}>{v.accountNumber}</span></div>}
                        </div>
                        {v.notes && <div style={{ marginTop: "8px", fontSize: "12px", color: "var(--color-text-muted)", fontStyle: "italic" }}>{v.notes}</div>}
                        {v.contacts?.length > 0 && (
                          <div style={{ marginTop: "12px" }}>
                            <div style={{ fontSize: "11px", color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "6px" }}>Vendor Contacts</div>
                            {v.contacts.map((vc: any) => (
                              <div key={vc.id} style={{ display: "flex", alignItems: "center", gap: "8px", paddingBottom: "4px", fontSize: "13px" }}>
                                <span style={{ fontWeight: 500 }}>{vc.name}</span>
                                {vc.role && <span style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>({vc.role})</span>}
                                {vc.email && <a href={`mailto:${vc.email}`} style={{ fontSize: "12px", color: "var(--color-accent, var(--accent))" }}>{vc.email}</a>}
                                {vc.phone && <span style={{ fontSize: "12px", color: "var(--color-text-muted)" }}>{vc.phone}</span>}
                              </div>
                            ))}
                          </div>
                        )}
                        <div style={{ marginTop: "10px", paddingTop: "8px", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
                          <a href={`/vendors/${v.id}`} style={{ fontSize: "12px", color: "var(--color-accent, var(--accent))", textDecoration: "none" }}>View full vendor details →</a>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "Domains" && (
          <div style={{ maxWidth: "920px" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
              <button onClick={() => setShowAddWebsite(true)} className="btn btn-secondary">
                Add domain
              </button>
            </div>

            {showAddWebsite && (
              <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "10px", padding: "20px", marginBottom: "16px" }}>
                <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "16px" }}>New domain</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Domain *</label>
                    <input value={websiteForm.domain} onChange={e => setWebsiteForm(f => ({ ...f, domain: e.target.value }))} placeholder="example.com" autoFocus
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Label</label>
                    <input value={websiteForm.label} onChange={e => setWebsiteForm(f => ({ ...f, label: e.target.value }))} placeholder="e.g. Main site"
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Registrar</label>
                    <select value={websiteForm.registrarVendorId} onChange={e => {
                      const v = vendorsList.find(x => x.id === e.target.value)
                      // Linking the registrar vendor pulls its portal URL/account # (blank-only).
                      setWebsiteForm(f => ({
                        ...f,
                        registrarVendorId: e.target.value,
                        ...(e.target.value ? { registrar: "" } : {}),
                        ...(v && {
                          registrarUrl: f.registrarUrl || v.portalUrl || "",
                          accountNumber: f.accountNumber || v.accountNumber || "",
                        }),
                      }))
                    }} style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }}>
                      <option value="">— pick a vendor or type one below —</option>
                      {vendorsList.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  {!websiteForm.registrarVendorId && (
                    <div>
                      <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Registrar (not in list)</label>
                      <input value={websiteForm.registrar} onChange={e => setWebsiteForm(f => ({ ...f, registrar: e.target.value }))} placeholder="e.g. GoDaddy"
                        style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                    </div>
                  )}
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Registrar URL</label>
                    <input value={websiteForm.registrarUrl} onChange={e => setWebsiteForm(f => ({ ...f, registrarUrl: e.target.value }))} placeholder="https://..."
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Account number</label>
                    <input value={websiteForm.accountNumber} onChange={e => setWebsiteForm(f => ({ ...f, accountNumber: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                  <div>
                    <CredentialPicker
                      clientId={id as string}
                      label="Registrar login"
                      value={websiteForm.credentialId}
                      onChange={v => setWebsiteForm(f => ({ ...f, credentialId: v }))}
                      credentials={credentials}
                      prefillLabel={websiteForm.domain ? `${websiteForm.domain} registrar` : ""}
                    />
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingTop: "20px" }}>
                    <input type="checkbox" id="autoRenew" checked={websiteForm.autoRenew} onChange={e => setWebsiteForm(f => ({ ...f, autoRenew: e.target.checked }))} />
                    <label htmlFor="autoRenew" style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>Auto-renews</label>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingTop: "20px" }}>
                    <input type="checkbox" id="uptimeEnabled" checked={websiteForm.uptimeEnabled} onChange={e => setWebsiteForm(f => ({ ...f, uptimeEnabled: e.target.checked }))} />
                    <label htmlFor="uptimeEnabled" style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>Monitor uptime</label>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>Notes</label>
                    <input value={websiteForm.notes} onChange={e => setWebsiteForm(f => ({ ...f, notes: e.target.value }))}
                      style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={addWebsite} disabled={savingWebsite} className="btn btn-primary">
                    {savingWebsite ? "Saving..." : "Add"}
                  </button>
                  <button onClick={() => setShowAddWebsite(false)} className="btn btn-ghost">Cancel</button>
                </div>
              </div>
            )}

            <TabFilter value={websiteSearch} onChange={setWebsiteSearch} placeholder="Search domain, label, registrar..." matched={filteredWebsites.length} total={websites.length} />

            {loadingWebsites ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : websites.length === 0 && !showAddWebsite ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No domains yet. Add a domain to start monitoring expiry, SSL, and DNS.</div>
            ) : filteredWebsites.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No domains match your search.</div>
            ) : (
              <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", overflow: "hidden" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px 140px 130px", padding: "10px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                  {["Domain", "Domain expiry", "SSL expiry", "Registrar", ""].map(h => (
                    <div key={h} style={{ fontSize: "12px", fontWeight: 500, color: "var(--color-text-secondary)" }}>{h}</div>
                  ))}
                </div>
                {filteredWebsites.map((site, i) => {
                  const domainBadge = expiryBadge(site.expiresAt)
                  const sslBadge = expiryBadge(site.sslExpiresAt)
                  const dns = site.dnsRecords as Record<string, any> | null
                  const dnsOpen = expandedDns[site.id]
                  const isChecking = checkingWebsite === site.id
                  const showExtra = dnsOpen || editingWebsite === site.id
                  const borderBottom = i < filteredWebsites.length - 1 || showExtra ? "0.5px solid var(--color-border-tertiary)" : "none"
                  return (
                    <div key={site.id}>
                      {editingWebsite === site.id ? (
                        <div style={{ padding: "14px 16px", borderBottom, background: "var(--color-background-primary)" }}>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                            {[
                              { key: "label", label: "Label" },
                              { key: "registrar", label: "Registrar" },
                              { key: "registrarUrl", label: "Registrar URL" },
                              { key: "accountNumber", label: "Account number" },
                              { key: "notes", label: "Notes" },
                            ].map(({ key, label }) => (
                              <div key={key} style={key === "notes" ? { gridColumn: "1 / -1" } : {}}>
                                <label style={{ fontSize: "13px", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>{label}</label>
                                <input value={websiteEditForm[key] ?? ""} onChange={e => setWebsiteEditForm((f: any) => ({ ...f, [key]: e.target.value }))}
                                  style={{ width: "100%", padding: "8px 12px", fontSize: "14px", border: "0.5px solid var(--color-border-secondary)", borderRadius: "8px", background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }} />
                              </div>
                            ))}
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <input type="checkbox" checked={websiteEditForm.autoRenew ?? false} onChange={e => setWebsiteEditForm((f: any) => ({ ...f, autoRenew: e.target.checked }))} />
                              <label style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>Auto-renews</label>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <input type="checkbox" checked={websiteEditForm.uptimeEnabled ?? false} onChange={e => setWebsiteEditForm((f: any) => ({ ...f, uptimeEnabled: e.target.checked }))} />
                              <label style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>Monitor uptime</label>
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: "8px" }}>
                            <button onClick={() => updateWebsite(site.id)} className="btn btn-primary">Save</button>
                            <button onClick={() => setEditingWebsite(null)} className="btn btn-ghost">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px 140px 130px", padding: "12px 16px", borderBottom, background: "var(--color-background-primary)", alignItems: "center" }}>
                          <div>
                            <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--color-text-primary)" }}>{site.domain}</div>
                            {site.label && <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "2px" }}>{site.label}</div>}
                            {site.autoRenew && <div style={{ fontSize: "11px", color: "var(--color-text-muted)", marginTop: "2px" }}>Auto-renews</div>}
                            {site.uptimeEnabled && (
                              <div style={{ fontSize: "11px", marginTop: "3px", display: "flex", alignItems: "center", gap: "5px" }}>
                                <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: site.isUp ? "var(--accent2)" : "var(--danger)", flexShrink: 0 }} />
                                <span style={{ color: site.isUp ? "var(--accent2)" : "var(--danger)", fontWeight: 500 }}>{site.isUp ? "Up" : "Down"}</span>
                                {site.responseTimeMs != null && <span style={{ color: "var(--color-text-muted)" }}>· {site.responseTimeMs}ms</span>}
                                {site.uptimeCheckedAt && <span style={{ color: "var(--color-text-muted)" }}>· {new Date(site.uptimeCheckedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}
                              </div>
                            )}
                          </div>
                          <div>
                            <span style={{ fontSize: "12px", padding: "3px 8px", borderRadius: "6px", background: domainBadge.bg, color: domainBadge.color, fontWeight: 500 }}>
                              {domainBadge.label}
                            </span>
                            {site.expiresAt && (
                              <div style={{ fontSize: "11px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                                {new Date(site.expiresAt).toLocaleDateString()}
                              </div>
                            )}
                          </div>
                          <div>
                            {site.sslExpiresAt ? (
                              <>
                                <span style={{ fontSize: "12px", padding: "3px 8px", borderRadius: "6px", background: sslBadge.bg, color: sslBadge.color, fontWeight: 500 }}>
                                  {sslBadge.label}
                                </span>
                                <div style={{ fontSize: "11px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                                  {new Date(site.sslExpiresAt).toLocaleDateString()}
                                </div>
                              </>
                            ) : <span style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>—</span>}
                          </div>
                          <div style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
                            {site.registrarUrl ? (
                              <a href={site.registrarUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-text-secondary)" }}>{site.registrar ?? "Portal"}</a>
                            ) : site.registrar ?? "—"}
                          </div>
                          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                            <button onClick={() => checkWebsite(site.id)} disabled={isChecking} style={{ fontSize: "12px", color: "var(--color-accent)", background: "none", border: "none", cursor: isChecking ? "not-allowed" : "pointer", padding: 0, opacity: isChecking ? 0.5 : 1 }}>
                              {isChecking ? "Checking..." : "Check"}
                            </button>
                            <button onClick={() => { setEditingWebsite(site.id); setWebsiteEditForm({ label: site.label ?? "", registrar: site.registrar ?? "", registrarUrl: site.registrarUrl ?? "", accountNumber: site.accountNumber ?? "", autoRenew: site.autoRenew ?? false, uptimeEnabled: site.uptimeEnabled ?? false, notes: site.notes ?? "" }) }} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                              Edit
                            </button>
                            {dns && (
                              <button onClick={() => setExpandedDns(d => ({ ...d, [site.id]: !d[site.id] }))} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                                DNS {dnsOpen ? "▲" : "▼"}
                              </button>
                            )}
                            <button onClick={() => deleteWebsite(site.id)} style={{ fontSize: "12px", color: "var(--color-text-danger)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>Remove</button>
                          </div>
                        </div>
                      )}
                      {dnsOpen && dns && (
                        <div style={{ padding: "12px 16px", background: "var(--color-background-secondary)", borderBottom: i < filteredWebsites.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none" }}>
                          <div style={{ display: "grid", gridTemplateColumns: "60px 1fr", gap: "6px 12px", fontSize: "13px" }}>
                            {dns.A && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>A</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace" }}>{dns.A.join(", ")}</div></>}
                            {dns.AAAA && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>AAAA</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace" }}>{dns.AAAA.join(", ")}</div></>}
                            {dns.MX && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>MX</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace" }}>{dns.MX.map((r: any) => `${r.exchange} (${r.priority})`).join(", ")}</div></>}
                            {dns.NS && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>NS</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace" }}>{dns.NS.join(", ")}</div></>}
                            {dns.TXT && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>TXT</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace", wordBreak: "break-all" }}>{dns.TXT.join(" · ")}</div></>}
                            {dns.DMARC && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>DMARC</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace", wordBreak: "break-all" }}>{dns.DMARC.join(" · ")}</div></>}
                            {dns.DKIM && <><div style={{ color: "var(--color-text-muted)", fontWeight: 500 }}>DKIM</div><div style={{ color: "var(--color-text-primary)", fontFamily: "monospace", wordBreak: "break-all" }}>{Object.keys(dns.DKIM).join(", ")}</div></>}
                            {Object.keys(dns).length === 0 && <div style={{ gridColumn: "1 / -1", color: "var(--color-text-muted)" }}>No DNS records found</div>}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "Network" && (
          <div style={{ maxWidth: "960px" }}>
            {/* Network sub-tabs */}
            <div style={{ display: "flex", gap: "4px", marginBottom: "24px", borderBottom: "0.5px solid var(--color-border-tertiary)", paddingBottom: "0" }}>
              {(["ipam", "circuits", "racks", "wireless", "ptp", "shares", "diagram"] as const).map(t => (
                <button key={t} onClick={() => setNetworkSubTab(t)} style={{
                  fontSize: "13px", fontWeight: networkSubTab === t ? 600 : 400,
                  padding: "8px 16px", border: "none", background: "transparent", cursor: "pointer",
                  color: networkSubTab === t ? "var(--color-text-primary)" : "var(--color-text-secondary)",
                  borderBottom: networkSubTab === t ? "2px solid var(--color-text-primary)" : "2px solid transparent",
                  marginBottom: "-1px",
                }}>
                  {t === "ipam" ? "IPAM" : t === "circuits" ? "Circuits" : t === "racks" ? "Rack Diagrams" : t === "wireless" ? "Wireless" : t === "ptp" ? "PTP Bridges" : t === "shares" ? "File Shares" : "Topology Diagram"}
                </button>
              ))}
            </div>


            {/* Circuits sub-tab */}
            {networkSubTab === "circuits" && (
              <CircuitsPanel
                clientId={id as string}
                locations={client.locations.map((l: any) => ({ id: l.id, name: l.name }))}
                assets={assets.map((a: any) => ({ id: a.id, name: a.name, friendlyName: a.friendlyName ?? null, category: a.category }))}
                subnets={subnets.map((s: any) => ({ id: s.id, cidr: s.cidr, gateway: s.gateway ?? null, dns1: s.dns1 ?? null, dns2: s.dns2 ?? null }))}
              />
            )}

            {/* IPAM sub-tab */}
            {networkSubTab === "ipam" && (
              <div>
                {loadingSubnets ? (
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
                ) : (
                  <IpamPanel
                    subnets={subnets}
                    locations={client.locations}
                    assets={assets}
                    people={client.people}
                    clientId={id as string}
                    onSubnetsChange={setSubnets}
                  />
                )}
              </div>
            )}

            {/* Racks sub-tab */}
            {networkSubTab === "racks" && (
              <div>
                {loadingRacks ? (
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
                ) : (
                  <RackDiagram
                    racks={racks}
                    locations={client.locations}
                    networkDevices={networkDevices}
                    assets={assets}
                    clientId={id as string}
                    onRacksChange={setRacks}
                  />
                )}
              </div>
            )}

            {/* File Shares sub-tab */}
            {networkSubTab === "wireless" && (
              <div>
                {loadingWifi ? (
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
                ) : (
                  <WifiPanel
                    controllers={wifiControllers}
                    assets={assets}
                    networkDevices={networkDevices}
                    subnets={subnets}
                    credentials={phoneCredentials}
                    clientId={id as string}
                    onControllersChange={setWifiControllers}
                  />
                )}
              </div>
            )}

            {networkSubTab === "ptp" && (
              <div>
                {loadingPtp ? (
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
                ) : (
                  <PtpPanel
                    links={ptpLinks}
                    locations={client.locations}
                    credentials={phoneCredentials}
                    clientId={id as string}
                    onLinksChange={setPtpLinks}
                  />
                )}
              </div>
            )}

            {networkSubTab === "shares" && (
              <div>
                {loadingShares ? (
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
                ) : (
                  <FileSharesPanel
                    domains={adDomains}
                    shares={clientShares}
                    assets={assets}
                    clientId={id as string}
                    onDomainsChange={setAdDomains}
                    onSharesChange={setClientShares}
                  />
                )}
              </div>
            )}

            {networkSubTab === "diagram" && (
              <NetworkDiagramPanel clientId={id as string} />
            )}
          </div>
        )}

        {/* Switch port panel overlay — asset-based (new) */}
        {switchPanelAsset && (
          <SwitchPanel
            clientId={id as string}
            assetId={switchPanelAsset.id}
            deviceName={switchPanelAsset.name}
            vlans={vlans}
            onVlansChange={setVlans}
            assets={assets.map((a: any) => ({ id: a.id, name: a.name, friendlyName: a.friendlyName, category: a.category, macAddress: a.macAddress ?? null, interfaces: a.interfaces ?? [] }))}
            onClose={() => setSwitchPanelAsset(null)}
          />
        )}

        {/* Switch port panel overlay — device-based (legacy NetworkDevices) */}
        {switchPanelDevice && (
          <SwitchPanel
            clientId={id as string}
            deviceId={switchPanelDevice.id}
            deviceName={switchPanelDevice.name}
            vlans={vlans}
            onVlansChange={setVlans}
            assets={assets.map((a: any) => ({ id: a.id, name: a.name, friendlyName: a.friendlyName, category: a.category, macAddress: a.macAddress ?? null, interfaces: a.interfaces ?? [] }))}
            onClose={() => setSwitchPanelDevice(null)}
          />
        )}

        {activeTab === "Remote Access" && (
          <div style={{ maxWidth: "960px" }}>
            {loadingVpn ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : (
              <VpnPanel
                gateways={vpnGateways}
                assets={assets}
                networkDevices={networkDevices}
                people={client.people}
                vendors={vpnVendors}
                staffUsers={vpnStaffUsers}
                credentials={vpnCredentials}
                clientId={id as string}
                onGatewaysChange={setVpnGateways}
              />
            )}
          </div>
        )}

        {activeTab === "Phone System" && (
          <div style={{ maxWidth: "960px" }}>
            {loadingPhone ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : (
              <PhonePanel
                systems={phoneSystems}
                assets={assets}
                people={client.people}
                credentials={phoneCredentials}
                vendors={vpnVendors}
                clientId={id as string}
                onSystemsChange={setPhoneSystems}
              />
            )}
          </div>
        )}

        {activeTab === "Cameras" && (
          <div style={{ maxWidth: "960px" }}>
            {loadingCameras ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : (
              <CameraPanel
                systems={cameraSystems}
                assets={assets}
                credentials={phoneCredentials}
                clientId={id as string}
                onSystemsChange={setCameraSystems}
              />
            )}
          </div>
        )}

        {activeTab === "Documents" && (
          <div>
            <MergedDocumentsPanel clientId={id as string} autoNew={newParam === "1"} />
          </div>
        )}

        {activeTab === "SOPs" && (
          <div style={{ maxWidth: "820px" }}>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
              <a href={`/runbooks/new?clientId=${id}`} style={{ fontSize: "14px", fontWeight: 500, padding: "8px 16px", borderRadius: "8px", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", cursor: "pointer", textDecoration: "none", color: "var(--color-text-primary)" }}>
                New SOP
              </a>
            </div>
            {loadingRunbooks ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : clientRunbooks.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No SOPs yet for this client.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {clientRunbooks.map((rb: any) => (
                  <a key={rb.id} href={`/runbooks/${rb.id}`} style={{ textDecoration: "none", display: "block", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "10px", padding: "14px 18px", background: "var(--color-background-secondary)", color: "inherit" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "4px" }}>
                      <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--color-text-primary)" }}>{rb.title}</span>
                      {rb.category && (
                        <span style={{ fontSize: "11px", padding: "2px 8px", borderRadius: "10px", background: rb.category.color + "22", color: rb.category.color, border: `1px solid ${rb.category.color}44` }}>{rb.category.name}</span>
                      )}
                    </div>
                    {rb.summary && <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", marginBottom: "6px" }}>{rb.summary}</div>}
                    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                      {rb.steps.length > 0 && <span style={{ fontSize: "12px", color: "var(--color-text-muted)" }}>{rb.steps.length} steps</span>}
                      {rb.tags.map((t: any) => <span key={t.tagId} style={{ fontSize: "11px", color: "var(--color-text-muted)", background: "var(--color-background-hover)", padding: "1px 6px", borderRadius: "4px" }}>#{t.tag.name}</span>)}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "Portal" && (
          <PortalUsersPanel clientId={id as string} people={client.people} />
        )}

        {activeTab === "Portal Vault" && (
          <PortalVaultPanel clientId={id as string} />
        )}

        {activeTab === "Vendor Portal" && (
          <VendorPortalPanel clientId={id as string} />
        )}

        {activeTab === "Audit Trail" && (
          <div style={{ maxWidth: "680px" }}>
            {loadingActivity ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>Loading...</div>
            ) : activityEvents.length === 0 ? (
              <div style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>No activity yet.</div>
            ) : activityEvents.map((event) => {
              const typeConfig: Record<string, { label: string; color: string }> = {
                TECH_NOTE:           { label: "Tech note",    color: "#818cf8" },
                SITE_VISIT:          { label: "Site visit",   color: "#0ea5e9" },
                KNOWN_ISSUE:         { label: "Known issue",  color: "var(--warn)" },
                PLANNED_MAINTENANCE: { label: "Maintenance",  color: "#a78bfa" },
                CREDENTIAL_ROTATED:  { label: "Credential",   color: "var(--accent2)" },
                LICENSE_CHANGED:     { label: "License",      color: "var(--accent2)" },
                ASSET_ADDED:         { label: "Asset added",  color: "var(--accent2)" },
                ASSET_RETIRED:       { label: "Asset retired",color: "var(--muted)" },
                ASSET_UPDATED:       { label: "Asset update", color: "var(--muted)" },
                API_SYNC:            { label: "Sync",         color: "var(--muted)" },
                ALARM_TRIGGERED:     { label: "Alarm",        color: "var(--danger)" },
                USER_ADDED:          { label: "User added",   color: "var(--accent2)" },
                USER_REMOVED:        { label: "User removed", color: "var(--muted)" },
              }
              const cfg = typeConfig[event.eventType] ?? { label: event.eventType, color: "var(--muted)" }
              return (
                <div key={event.id} style={{
                  display: "flex", gap: "14px", marginBottom: "12px",
                  opacity: event.dismissedAt ? 0.5 : 1,
                }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: "4px" }}>
                    <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
                    <div style={{ width: "1px", flex: 1, background: "var(--color-border-tertiary)", marginTop: "4px" }} />
                  </div>
                  <div style={{
                    flex: 1, background: event.isPinned ? "var(--color-background-secondary)" : "transparent",
                    border: event.isPinned ? "0.5px solid var(--color-border-secondary)" : "0.5px solid transparent",
                    borderRadius: "10px", padding: event.isPinned ? "12px 14px" : "0 0 12px 0",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "4px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "11px", fontWeight: 500, color: cfg.color, textTransform: "uppercase", letterSpacing: "0.04em" }}>{cfg.label}</span>
                        {event.isPinned && <span style={{ fontSize: "11px", color: "var(--color-text-secondary)" }}>pinned</span>}
                      </div>
                      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                        <span style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                          {new Date(event.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                        </span>
                        <button onClick={() => togglePin(event.id, event.isPinned)} style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                          {event.isPinned ? "Unpin" : "Pin"}
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--color-text-primary)", marginBottom: event.body ? "4px" : 0 }}>{event.title}</div>
                    {event.body && <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", lineHeight: "1.5", whiteSpace: "pre-wrap" }}>{event.body}</div>}
                    {event.staffUser && (
                      <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "6px" }}>
                        {event.staffUser.name ?? event.staffUser.email}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      {scopedSearchOpen && client && (
        <SearchModal
          onClose={() => setScopedSearchOpen(false)}
          scopeClientId={client.id}
          scopeClientName={client.name}
        />
      )}
    </AppShell>
  )
}
