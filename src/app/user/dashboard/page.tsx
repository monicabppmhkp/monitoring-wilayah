'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { supabase, type BaliRegencyRow } from '@/lib/supabase';
import {
  RegionFocusModal,
  type MapWilayahRecord,
} from '@/components/BaliAdminMapClient';
import '@/app/dashboard.css';

const BaliAdminMapClient = dynamic(
  () => import('@/components/BaliAdminMapClient'),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          padding: '2.25rem 1rem',
          textAlign: 'center',
          color: '#94a3b8',
          fontSize: '0.82rem',
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          borderRadius: '0.75rem',
          border: '1px solid rgba(148, 163, 184, 0.16)',
        }}
      >
        Memuat peta Bali...
      </div>
    ),
  }
);

const DASHBOARD_CONFIG = {
  appTitle: 'Sebaran Sertifikasi',
  provinceLabel: 'Provinsi Bali',
  lowLabel: 'sedikit',
  highLabel: 'banyak data',
};

const BALI_REGENCIES = [
  'Kab. Badung',
  'Kab. Bangli',
  'Kab. Buleleng',
  'Kab. Gianyar',
  'Kab. Jembrana',
  'Kab. Karangasem',
  'Kab. Klungkung',
  'Kab. Tabanan',
  'Kota Denpasar',
];

const JENIS_SERTIFIKASI_OPTIONS = [
  'CBIB',
  'CPIB',
  'CPPIB',
  'CPOIB',
  'CDOIB',
  'CPIB Kapal',
  'HACCP',
  'SKP',
  'SPDI',
];

const BULAN_OPTIONS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const ADMIN_STORAGE_KEY = 'bali_scpb_admin_session';
const ADMIN_WELCOME_KEY = 'bali_scpb_admin_welcome';
const ADMIN_PIN = process.env.NEXT_PUBLIC_ADMIN_PIN || '123456';

type ExpiryStatus = 'green' | 'yellow' | 'red';

interface ExpiryInfo {
  status: ExpiryStatus;
  daysLeft: number | null;
  color: string;
  blinkClass: string;
  label: string;
}

type WilayahRecord = BaliRegencyRow & {
  certification_type?: string | null;
  commodity_scope?: string | null;
  certification_grade?: string | null;
  certification_month?: string | null;
  certification_year?: number | string | null;
  valid_from?: string | null;
  valid_until?: string | null;
};

function getRegionKey(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('jembrana')) return 'jembrana';
  if (lower.includes('buleleng')) return 'buleleng';
  if (lower.includes('bangli')) return 'bangli';
  if (lower.includes('karangasem')) return 'karangasem';
  if (lower.includes('tabanan')) return 'tabanan';
  if (lower.includes('gianyar')) return 'gianyar';
  if (lower.includes('badung')) return 'badung';
  if (lower.includes('denpasar')) return 'denpasar';
  if (lower.includes('klungkung')) return 'klungkung';
  return lower.replace(/[^a-z0-9]+/g, '-');
}

function isValidBaliCoords(
  lat: number | null | undefined,
  lon: number | null | undefined
): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return lat >= -9.2 && lat <= -7.8 && lon >= 114.0 && lon <= 116.0;
}

function buildGoogleMapsUrl(row: WilayahRecord): string | null {
  if (isValidBaliCoords(row.latitude, row.longitude)) {
    return `https://www.google.com/maps/search/?api=1&query=${row.latitude},${row.longitude}`;
  }
  const queryParts = [row.notes, row.address, row.regency_name, 'Bali']
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  if (queryParts.length === 0) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    queryParts.join(', ')
  )}`;
}

function getCertificationType(row: WilayahRecord): string {
  return String(row.certification_type || '').trim();
}

function getCommodityScope(row: WilayahRecord): string {
  return String(row.commodity_scope || '').trim();
}

function getCertificationGrade(row: WilayahRecord): string {
  return String(row.certification_grade || '').trim();
}

function getCertificationMonth(row: WilayahRecord): string {
  return String(row.certification_month || '').trim();
}

function getCertificationYear(row: WilayahRecord): string {
  if (row.certification_year === null || row.certification_year === undefined) {
    return '';
  }
  return String(row.certification_year).trim();
}

function getCertificationPeriod(row: WilayahRecord): string {
  const bulan = getCertificationMonth(row);
  const tahun = getCertificationYear(row);
  if (bulan && tahun) return `${bulan} ${tahun}`;
  return bulan || tahun || '-';
}

function formatDateId(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getExpiryInfo(validUntilStr: string | null | undefined): ExpiryInfo {
  if (!validUntilStr) {
    return {
      status: 'green',
      daysLeft: null,
      color: '#10b981',
      blinkClass: '',
      label: 'Masa aktif > 3 bulan',
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const exp = new Date(validUntilStr);
  if (Number.isNaN(exp.getTime())) {
    return {
      status: 'green',
      daysLeft: null,
      color: '#10b981',
      blinkClass: '',
      label: 'Masa aktif > 3 bulan',
    };
  }
  exp.setHours(0, 0, 0, 0);

  const daysLeft = Math.ceil(
    (exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (daysLeft <= 30) {
    return {
      status: 'red',
      daysLeft,
      color: '#ef4444',
      blinkClass: 'bali-marker-blink-red',
      label:
        daysLeft < 0
          ? `Habis ${Math.abs(daysLeft)} hari lalu (Merah)`
          : `Sisa ${daysLeft} hari / ≤ 1 bulan (Merah)`,
    };
  }

  if (daysLeft <= 90) {
    return {
      status: 'yellow',
      daysLeft,
      color: '#facc15',
      blinkClass: 'bali-marker-blink-yellow',
      label: `Sisa ${daysLeft} hari / ≤ 2 bulan (Kuning)`,
    };
  }

  return {
    status: 'green',
    daysLeft,
    color: '#10b981',
    blinkClass: '',
    label: `Sisa ${daysLeft} hari / > 3 bulan (Hijau)`,
  };
}

export default function UserDashboardPage() {
  const router = useRouter();

  const [rows, setRows] = useState<WilayahRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusedModalRegionKey, setFocusedModalRegionKey] = useState<string | null>(null);

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [filterYear, setFilterYear] = useState<string>('all');
  const [customYearInput, setCustomYearInput] = useState<string>('');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterCertType, setFilterCertType] = useState<string>('all');
  const [filterRegencyKey, setFilterRegencyKey] = useState<string>('all');

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedRegionKey, setExpandedRegionKey] = useState<string | null>(null);
  const [pageSizePerGroup, setPageSizePerGroup] = useState<number>(5);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusedModalRegionKey(null);
        setPinModalOpen(false);
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('bali_regency_data')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setRows((data as WilayahRecord[]) || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const handleOpenPinModal = () => {
    setPinInput('');
    setPinError(null);
    setPinModalOpen(true);
  };

  const handleAdminLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === ADMIN_PIN) {
      try {
        window.sessionStorage.setItem(ADMIN_STORAGE_KEY, 'true');
        window.sessionStorage.setItem(ADMIN_WELCOME_KEY, 'true');
      } catch {
        // Abaikan jika browser memblokir sessionStorage
      }
      setPinModalOpen(false);
      setPinInput('');
      setPinError(null);
      router.push('/admin/dashboard');
    } else {
      setPinError('PIN admin salah. Silakan coba lagi.');
    }
  };

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const startYear = 2010;
    const setYears = new Set<string>();

    for (let y = currentYear; y >= startYear; y--) {
      setYears.add(String(y));
    }

    for (const r of rows) {
      const yr = getCertificationYear(r);
      if (yr) setYears.add(yr);
    }

    return Array.from(setYears).sort((a, b) => Number(b) - Number(a));
  }, [rows]);

  const effectiveYearFilter =
    filterYear === '__custom__' ? customYearInput.trim() : filterYear;

  const hasActiveCardFilter =
    (effectiveYearFilter !== '' && effectiveYearFilter !== 'all') ||
    filterMonth !== 'all' ||
    filterCertType !== 'all' ||
    filterRegencyKey !== 'all';

  const handleResetCardFilters = () => {
    setFilterYear('all');
    setCustomYearInput('');
    setFilterMonth('all');
    setFilterCertType('all');
    setFilterRegencyKey('all');
    setExpandedRegionKey(null);
    setSelectedId(null);
  };

  const periodAndTypeFilteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (
        effectiveYearFilter &&
        effectiveYearFilter !== 'all' &&
        getCertificationYear(r) !== effectiveYearFilter
      ) {
        return false;
      }
      if (
        filterMonth !== 'all' &&
        getCertificationMonth(r).toLowerCase() !== filterMonth.toLowerCase()
      ) {
        return false;
      }
      if (
        filterCertType !== 'all' &&
        getCertificationType(r).toLowerCase() !== filterCertType.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [rows, effectiveYearFilter, filterMonth, filterCertType]);

  const cardFilteredRows = useMemo(() => {
    return periodAndTypeFilteredRows.filter((r) => {
      if (
        filterRegencyKey !== 'all' &&
        getRegionKey(r.regency_name) !== filterRegencyKey
      ) {
        return false;
      }
      return true;
    });
  }, [periodAndTypeFilteredRows, filterRegencyKey]);

  const donutSourceRows = useMemo(() => {
    return filterRegencyKey === 'all' ? periodAndTypeFilteredRows : cardFilteredRows;
  }, [filterRegencyKey, periodAndTypeFilteredRows, cardFilteredRows]);

  const donutScopeLabel = useMemo(() => {
    if (filterRegencyKey === 'all') return 'Seluruh Bali';
    const found = BALI_REGENCIES.find(
      (reg) => getRegionKey(reg) === filterRegencyKey
    );
    return found || filterRegencyKey;
  }, [filterRegencyKey]);

  const handleToggleCertFromDonut = (certType: string) => {
    setFilterCertType((prev) => (prev === certType ? 'all' : certType));
  };

  const grandTotal = useMemo(() => cardFilteredRows.length, [cardFilteredRows]);

  const countByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of cardFilteredRows) {
      const key = getRegionKey(r.regency_name);
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [cardFilteredRows]);

  const firstRowByRegionKey = useMemo(() => {
    const map: Record<string, WilayahRecord> = {};
    for (const r of cardFilteredRows) {
      const key = getRegionKey(r.regency_name);
      if (!map[key]) map[key] = r;
    }
    return map;
  }, [cardFilteredRows]);

  const activeRegions = useMemo(() => {
    const activeKeys = new Set<string>();
    for (const r of cardFilteredRows) {
      activeKeys.add(getRegionKey(r.regency_name));
    }
    return activeKeys.size;
  }, [cardFilteredRows]);

  const groupedEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filteredRows = cardFilteredRows.filter((r) => {
      if (!query) return true;
      const expiryLabel = getExpiryInfo(r.valid_until).label;
      const haystack = [
        r.notes || '',
        r.regency_name || '',
        getCertificationType(r),
        getCommodityScope(r),
        getCertificationGrade(r),
        getCertificationPeriod(r),
        formatDateId(r.valid_from),
        formatDateId(r.valid_until),
        expiryLabel,
        r.address || '',
        r.latitude !== null && r.latitude !== undefined ? String(r.latitude) : '',
        r.longitude !== null && r.longitude !== undefined ? String(r.longitude) : '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    const groupsMap: Record<
      string,
      {
        key: string;
        regencyName: string;
        totalEntries: number;
        items: WilayahRecord[];
      }
    > = {};

    for (const reg of BALI_REGENCIES) {
      const key = getRegionKey(reg);
      if (filterRegencyKey !== 'all' && key !== filterRegencyKey) continue;
      groupsMap[key] = {
        key,
        regencyName: reg,
        totalEntries: 0,
        items: [],
      };
    }

    for (const r of filteredRows) {
      const key = getRegionKey(r.regency_name);
      if (!groupsMap[key]) {
        groupsMap[key] = {
          key,
          regencyName: r.regency_name,
          totalEntries: 0,
          items: [],
        };
      }
      groupsMap[key].items.push(r);
      groupsMap[key].totalEntries += 1;
    }

    return Object.values(groupsMap)
      .filter(
        (g) =>
          g.items.length > 0 ||
          (!query && !hasActiveCardFilter) ||
          (filterRegencyKey !== 'all' && g.key === filterRegencyKey)
      )
      .sort((a, b) => b.totalEntries - a.totalEntries);
  }, [cardFilteredRows, searchQuery, filterRegencyKey, hasActiveCardFilter]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) return;
    const matchRow = cardFilteredRows.find((r) => {
      const haystack = [
        r.notes || '',
        r.regency_name || '',
        getCertificationType(r),
        getCommodityScope(r),
        getCertificationGrade(r),
        getCertificationPeriod(r),
        r.address || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmed);
    });
    if (matchRow) {
      setExpandedRegionKey(getRegionKey(matchRow.regency_name));
    }
  };

  const toggleGroupExpand = (key: string) => {
    setExpandedRegionKey((prev) => (prev === key ? null : key));
  };

  const selectedRow = rows.find((r) => r.id === selectedId) || null;

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR USER */}
      <aside className={`app-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-brand-title">Sistem Monitoring Wilayah</div>
          <div className="sidebar-brand-sub">{DASHBOARD_CONFIG.provinceLabel}</div>
        </div>

        <div>
          <div className="sidebar-section-label">MENU</div>
          <nav className="sidebar-nav">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                router.push('/user/dashboard');
              }}
              className="sidebar-item sidebar-item-active"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="sidebar-item-icon"
              >
                <rect x="3" y="3" width="7" height="18" rx="1.5" />
                <rect x="14" y="3" width="7" height="8" rx="1.5" />
                <rect x="14" y="15" width="7" height="6" rx="1.5" />
              </svg>
              <span>Dashboard</span>
            </button>
          </nav>
        </div>
      </aside>

      {/* MAIN CONTENT USER */}
      <main className="dash-page">
        <div className="dash-container">
          <div className="dash-header">
            <div className="dash-title-group">
              <button
                type="button"
                aria-label="Buka Menu"
                onClick={() => setSidebarOpen((prev) => !prev)}
                className="mobile-menu-btn"
              >
                ☰
              </button>
              <span className="dash-accent-bar" />
              <div>
                <div className="dash-title-row">
                  <h1 className="dash-title">{DASHBOARD_CONFIG.appTitle}</h1>
                  <span className="role-badge">
                    Halaman User • Lihat Data
                  </span>
                </div>
                <p className="dash-subtitle">
                  Fokus {DASHBOARD_CONFIG.provinceLabel} • Mode user: hanya melihat data
                </p>
              </div>
            </div>

            <div className="dash-actions">
              {selectedId && (
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="btn btn-secondary"
                >
                  Reset Pilihan
                </button>
              )}

              <button
                type="button"
                onClick={handleOpenPinModal}
                className="btn btn-primary"
              >
                Login Admin
              </button>
            </div>
          </div>

          {errorMsg && <div className="error-banner">{errorMsg}</div>}

          <section className="main-card">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-icon">🗺️</div>
                <h2 className="card-title">
                  {DASHBOARD_CONFIG.appTitle} — {DASHBOARD_CONFIG.provinceLabel}
                </h2>
              </div>

              <div className="summary-pill">
                <span>{DASHBOARD_CONFIG.provinceLabel}</span>
                <span>•</span>
                <span className="summary-pill-count">
                  {grandTotal.toLocaleString('id-ID')} data
                </span>
                <span>•</span>
                <span className="summary-pill-active">
                  {activeRegions} wilayah aktif
                </span>
              </div>
            </div>

            {/* BAR FILTER */}
            <div className="filter-bar-grid">
              <select
                aria-label="Filter Tahun"
                value={filterYear}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setFilterYear(nextVal);
                  if (nextVal !== '__custom__') {
                    setCustomYearInput('');
                  }
                }}
                className="form-input filter-control"
              >
                <option value="all" style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                  Semua Tahun
                </option>
                {yearOptions.map((yr) => (
                  <option
                    key={yr}
                    value={yr}
                    style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}
                  >
                    {yr}
                  </option>
                ))}
                <option value="__custom__" style={{ backgroundColor: '#0f172a', color: '#5eead4' }}>
                  Tahun Lainnya...
                </option>
              </select>

              {filterYear === '__custom__' && (
                <input
                  type="number"
                  min={1990}
                  max={2100}
                  aria-label="Ketik Tahun"
                  value={customYearInput}
                  onChange={(e) => setCustomYearInput(e.target.value)}
                  placeholder="Ketik tahun (mis. 2008)"
                  className="form-input filter-control"
                />
              )}

              <select
                aria-label="Filter Bulan"
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="form-input filter-control"
              >
                <option value="all" style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                  Semua Bulan
                </option>
                {BULAN_OPTIONS.map((bulan) => (
                  <option
                    key={bulan}
                    value={bulan}
                    style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}
                  >
                    Bulan: {bulan}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Jenis Sertifikat"
                value={filterCertType}
                onChange={(e) => setFilterCertType(e.target.value)}
                className="form-input filter-control"
              >
                <option value="all" style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                  Semua Jenis Sertifikat
                </option>
                {JENIS_SERTIFIKASI_OPTIONS.map((jenis) => (
                  <option
                    key={jenis}
                    value={jenis}
                    style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}
                  >
                    {jenis}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Kabupaten / Kota"
                value={filterRegencyKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterRegencyKey(val);
                  setExpandedRegionKey(val !== 'all' ? val : null);
                }}
                className="form-input filter-control"
              >
                <option value="all" style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                  Semua Kabupaten / Kota
                </option>
                {BALI_REGENCIES.map((reg) => (
                  <option
                    key={reg}
                    value={getRegionKey(reg)}
                    style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}
                  >
                    {reg}
                  </option>
                ))}
              </select>

              {hasActiveCardFilter && (
                <button
                  type="button"
                  onClick={handleResetCardFilters}
                  className="btn btn-secondary filter-reset-btn"
                  style={{ padding: '0.42rem 0.75rem', fontSize: '0.76rem' }}
                >
                  Reset Filter
                </button>
              )}
            </div>

            {/* PETA FULL DENGAN GRAFIK DONUT */}
            <div className="map-stage-wrap">
              <BaliAdminMapClient
                rows={cardFilteredRows as MapWilayahRecord[]}
                countByKey={countByKey}
                firstRowByRegionKey={
                  firstRowByRegionKey as Record<string, MapWilayahRecord>
                }
                donutSourceRows={donutSourceRows as MapWilayahRecord[]}
                donutScopeLabel={donutScopeLabel}
                filterCertType={filterCertType}
                filterRegencyKey={filterRegencyKey}
                selectedId={selectedId}
                lowLabel={DASHBOARD_CONFIG.lowLabel}
                highLabel={DASHBOARD_CONFIG.highLabel}
                onToggleCertType={handleToggleCertFromDonut}
                onSelectRegion={(key) => {
                  const nextRegKey = filterRegencyKey === key ? 'all' : key;
                  setFilterRegencyKey(nextRegKey);
                  setExpandedRegionKey(nextRegKey !== 'all' ? nextRegKey : null);
                  setFocusedModalRegionKey(key);
                }}
                onSelectMarker={(id) => setSelectedId(id)}
              />
            </div>
          </section>

          <section className="main-card" style={{ marginTop: '1.25rem' }}>
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-icon">📋</div>
                <h2 className="card-title">Data Lokasi & Perusahaan per Wilayah</h2>
              </div>

              <div className="summary-pill">
                <span>{cardFilteredRows.length} data tampil</span>
                {selectedRow && (
                  <>
                    <span>•</span>
                    <span className="summary-pill-active">
                      Dipilih: {selectedRow.notes || selectedRow.regency_name}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="map-stage-wrap">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '0.9rem',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', flex: 1 }}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder="Cari PT, jenis, komoditas, grade, masa aktif..."
                    className="form-input"
                    style={{ maxWidth: '310px', padding: '0.42rem 0.7rem', fontSize: '0.78rem' }}
                  />

                  <select
                    value={filterRegencyKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFilterRegencyKey(val);
                      setExpandedRegionKey(val !== 'all' ? val : null);
                    }}
                    className="form-input"
                    style={{ maxWidth: '200px', padding: '0.42rem 0.7rem', fontSize: '0.78rem' }}
                  >
                    <option value="all" style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                      Semua Kabupaten / Kota
                    </option>
                    {BALI_REGENCIES.map((reg) => (
                      <option
                        key={reg}
                        value={getRegionKey(reg)}
                        style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}
                      >
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.75rem',
                    color: '#94a3b8',
                  }}
                >
                  <span>Tampil awal / wilayah:</span>
                  <select
                    value={pageSizePerGroup}
                    onChange={(e) => setPageSizePerGroup(Number(e.target.value))}
                    className="form-input"
                    style={{ width: 'auto', padding: '0.32rem 0.5rem', fontSize: '0.75rem' }}
                  >
                    <option value={5} style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                      5
                    </option>
                    <option value={10} style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                      10
                    </option>
                    <option value={25} style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                      25
                    </option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div
                  style={{
                    padding: '1.5rem',
                    textAlign: 'center',
                    color: '#94a3b8',
                    fontSize: '0.8rem',
                  }}
                >
                  Memuat data...
                </div>
              ) : groupedEntries.length === 0 ? (
                <div
                  style={{
                    padding: '1.5rem',
                    textAlign: 'center',
                    color: '#94a3b8',
                    fontSize: '0.8rem',
                  }}
                >
                  Tidak ada data yang cocok dengan filter.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  {groupedEntries.map((group) => {
                    const isExpanded = expandedRegionKey === group.key;
                    const visibleItems = group.items.slice(0, pageSizePerGroup);
                    const hiddenCount = Math.max(0, group.items.length - visibleItems.length);

                    return (
                      <div
                        key={group.key}
                        style={{
                          border: '1px solid rgba(148, 163, 184, 0.16)',
                          borderRadius: '0.65rem',
                          backgroundColor: 'rgba(15, 23, 42, 0.55)',
                          overflow: 'hidden',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleGroupExpand(group.key)}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.75rem',
                            padding: '0.65rem 0.9rem',
                            background: isExpanded
                              ? 'rgba(56, 189, 248, 0.14)'
                              : 'rgba(30, 41, 59, 0.55)',
                            border: 'none',
                            color: '#f8fafc',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                color: '#38bdf8',
                                width: '1rem',
                                display: 'inline-block',
                              }}
                            >
                              {isExpanded ? '▼' : '▶'}
                            </span>
                            <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                              {group.regencyName}
                            </span>
                            <span
                              style={{
                                fontSize: '0.72rem',
                                color: '#94a3b8',
                                backgroundColor: 'rgba(15, 23, 42, 0.7)',
                                padding: '0.15rem 0.5rem',
                                borderRadius: '999px',
                              }}
                            >
                              {group.items.length} entri
                            </span>
                          </div>

                          <div
                            style={{
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              color: '#5eead4',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {group.totalEntries.toLocaleString('id-ID')} data
                          </div>
                        </button>

                        {isExpanded && (
                          <div style={{ overflowX: 'auto', padding: '0.35rem 0.75rem 0.75rem' }}>
                            {group.items.length === 0 ? (
                              <div
                                style={{
                                  padding: '0.7rem',
                                  fontSize: '0.76rem',
                                  color: '#64748b',
                                  textAlign: 'center',
                                }}
                              >
                                Belum ada data perusahaan di {group.regencyName}.
                              </div>
                            ) : (
                              <>
                                <table
                                  style={{
                                    width: '100%',
                                    borderCollapse: 'collapse',
                                    fontSize: '0.78rem',
                                    color: '#e2e8f0',
                                  }}
                                >
                                  <thead>
                                    <tr
                                      style={{
                                        borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
                                        textAlign: 'left',
                                        color: '#94a3b8',
                                      }}
                                    >
                                      <th style={{ padding: '0.5rem 0.5rem', width: '2.5rem' }}>#</th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>Nama Tempat / PT</th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>Jenis Sertifikasi</th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>
                                        Komoditas / Ruang Lingkup
                                      </th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>Grade Sertifikasi</th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>Masa Aktif</th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>Alamat / Lokasi</th>
                                      <th style={{ padding: '0.5rem 0.5rem' }}>Koordinat (Lat, Lon)</th>
                                      <th style={{ padding: '0.5rem 0.5rem', textAlign: 'right' }}>
                                        Peta
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {visibleItems.map((item, idx) => {
                                      const isRowSelected = selectedId === item.id;
                                      const hasCoord = isValidBaliCoords(
                                        item.latitude,
                                        item.longitude
                                      );
                                      const mapsUrl = buildGoogleMapsUrl(item);
                                      const itemExpiry = getExpiryInfo(item.valid_until);
                                      return (
                                        <tr
                                          key={item.id}
                                          onClick={() =>
                                            setSelectedId(isRowSelected ? null : item.id)
                                          }
                                          style={{
                                            borderBottom:
                                              '1px solid rgba(148, 163, 184, 0.08)',
                                            backgroundColor: isRowSelected
                                              ? 'rgba(45, 212, 191, 0.12)'
                                              : 'transparent',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          <td style={{ padding: '0.55rem 0.5rem', color: '#94a3b8' }}>
                                            {idx + 1}
                                          </td>
                                          <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600 }}>
                                            {item.notes || '-'}
                                          </td>
                                          <td
                                            style={{
                                              padding: '0.55rem 0.5rem',
                                              fontWeight: 700,
                                              color: '#38bdf8',
                                            }}
                                          >
                                            {getCertificationType(item) || '-'}
                                          </td>
                                          <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600 }}>
                                            {getCommodityScope(item) || '-'}
                                          </td>
                                          <td style={{ padding: '0.55rem 0.5rem', color: '#5eead4' }}>
                                            {getCertificationGrade(item) || '-'}
                                          </td>
                                          <td style={{ padding: '0.55rem 0.5rem', color: '#cbd5e1' }}>
                                            <div>
                                              {formatDateId(item.valid_from)} –{' '}
                                              {formatDateId(item.valid_until)}
                                            </div>
                                            <div
                                              style={{
                                                fontSize: '0.69rem',
                                                fontWeight: 700,
                                                color: itemExpiry.color,
                                              }}
                                            >
                                              {itemExpiry.label}
                                            </div>
                                          </td>
                                          <td style={{ padding: '0.55rem 0.5rem', color: '#cbd5e1' }}>
                                            {item.address || '-'}
                                          </td>
                                          <td
                                            style={{
                                              padding: '0.55rem 0.5rem',
                                              color: hasCoord ? '#5eead4' : '#64748b',
                                              fontVariantNumeric: 'tabular-nums',
                                              whiteSpace: 'nowrap',
                                            }}
                                          >
                                            {hasCoord
                                              ? `${item.latitude}, ${item.longitude}`
                                              : '-'}
                                          </td>
                                          <td
                                            style={{
                                              padding: '0.55rem 0.5rem',
                                              textAlign: 'right',
                                              whiteSpace: 'nowrap',
                                            }}
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            {mapsUrl ? (
                                              <a
                                                href={mapsUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="btn-mini btn-mini-edit"
                                                style={{
                                                  display: 'inline-block',
                                                  textDecoration: 'none',
                                                }}
                                              >
                                                Buka Maps
                                              </a>
                                            ) : (
                                              <span style={{ color: '#64748b' }}>-</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>

                                {hiddenCount > 0 && (
                                  <div
                                    style={{
                                      marginTop: '0.5rem',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      fontSize: '0.73rem',
                                      color: '#94a3b8',
                                    }}
                                  >
                                    <span>
                                      Menampilkan {visibleItems.length} dari {group.items.length}{' '}
                                      data di {group.regencyName}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setPageSizePerGroup((n) => n + 25)}
                                      className="btn-mini btn-mini-edit"
                                    >
                                      Tampilkan Semua
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        <RegionFocusModal
          regionKey={focusedModalRegionKey}
          onClose={() => setFocusedModalRegionKey(null)}
          items={cardFilteredRows as MapWilayahRecord[]}
          selectedId={selectedId}
          onSelectMarker={(id) => setSelectedId(id)}
        />

        {/* MODAL LOGIN ADMIN */}
        {pinModalOpen && (
          <div onClick={() => setPinModalOpen(false)} className="modal-backdrop">
            <div onClick={(e) => e.stopPropagation()} className="modal-card">
              <div className="modal-header">
                <div>
                  <h3 className="modal-title">Login Admin</h3>
                  <p className="modal-desc">
                    Masukkan PIN untuk mengakses mode kelola data {DASHBOARD_CONFIG.provinceLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="modal-close"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleAdminLoginSubmit} className="form-stack">
                <div>
                  <label className="form-label">PIN Admin</label>
                  <input
                    type="password"
                    required
                    autoFocus
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Masukkan PIN admin"
                    className="form-input"
                  />
                </div>

                {pinError && (
                  <div style={{ fontSize: '0.75rem', color: '#f87171' }}>
                    {pinError}
                  </div>
                )}

                <div className="modal-footer">
                  <button
                    type="button"
                    onClick={() => setPinModalOpen(false)}
                    className="btn btn-secondary"
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Masuk Admin
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}