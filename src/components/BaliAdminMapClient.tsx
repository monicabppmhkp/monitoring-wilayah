'use client';

import React, { useMemo, useRef, useState } from 'react';
import { geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import baliGeoJson from '@/data/bali-regencies.json';

export interface MapWilayahRecord {
  id: string;
  regency_name: string;
  vessel_count?: number | null;
  location_label?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  updated_at?: string | null;
  certification_type?: string | null;
  commodity_scope?: string | null;
  certification_grade?: string | null;
  certification_month?: string | null;
  certification_year?: number | string | null;
  valid_from?: string | null;
  valid_until?: string | null;
}

export interface MapExpiryInfo {
  status: 'green' | 'yellow' | 'red';
  daysLeft: number | null;
  color: string;
  blinkClass: string;
  label: string;
}

interface GeoFeatureItem {
  type: 'Feature';
  properties?: Record<string, unknown>;
  geometry: GeoPermissibleObjects;
}

interface GeoCollectionData {
  type: 'FeatureCollection';
  features?: GeoFeatureItem[];
}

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

const CERT_DONUT_COLORS: Record<string, string> = {
  CBIB: '#ec4899',
  CPIB: '#0284c7',
  CPPIB: '#f97316',
  CPOIB: '#10b981',
  CDOIB: '#8b5cf6',
  'CPIB Kapal': '#eab308',
  HACCP: '#ef4444',
  SKP: '#14b8a6',
  SPDI: '#6366f1',
};

const SVG_WIDTH = 960;
const SVG_HEIGHT = 360;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_STEP = 0.5;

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

function extractFeatureLabel(props?: Record<string, unknown>): string {
  if (!props) return 'Wilayah Bali';
  const candidates = [
    props.NAME_2,
    props.name_2,
    props.kabkot,
    props.KABKOT,
    props.WADMKK,
    props.NAME,
    props.name,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  return 'Wilayah Bali';
}

function getOceanBlueShade(count: number): string {
  if (count >= 12) return '#0369a1';
  if (count >= 7) return '#0284c7';
  if (count >= 4) return '#0ea5e9';
  if (count > 0) return '#38bdf8';
  return '#24334a';
}

function isValidBaliCoords(
  lat: number | null | undefined,
  lon: number | null | undefined
): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return lat >= -9.2 && lat <= -7.8 && lon >= 114.0 && lon <= 116.0;
}

function buildGoogleMapsUrl(row: MapWilayahRecord): string | null {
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

function getCertificationType(row: MapWilayahRecord): string {
  return String(row.certification_type || '').trim();
}

function getCommodityScope(row: MapWilayahRecord): string {
  return String(row.commodity_scope || '').trim();
}

function getCertificationGrade(row: MapWilayahRecord): string {
  return String(row.certification_grade || '').trim();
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

function getExpiryInfo(validUntilStr: string | null | undefined): MapExpiryInfo {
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

  const daysLeft = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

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

function CertDonutOverlayCard({
  items,
  scopeLabel,
  activeCertType,
  onSelectCertType,
}: {
  items: MapWilayahRecord[];
  scopeLabel: string;
  activeCertType: string;
  onSelectCertType: (certType: string) => void;
}) {
  const [minimized, setMinimized] = useState(false);

  const chartStats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const jenis of JENIS_SERTIFIKASI_OPTIONS) counts[jenis] = 0;

    for (const row of items) {
      const rawJenis = getCertificationType(row).toLowerCase();
      if (!rawJenis) continue;
      const matched = JENIS_SERTIFIKASI_OPTIONS.find(
        (opt) => opt.toLowerCase() === rawJenis
      );
      if (matched) counts[matched] += 1;
    }

    const total = Object.values(counts).reduce((acc, n) => acc + n, 0);
    let cumulativePct = 0;

    const slices = JENIS_SERTIFIKASI_OPTIONS.map((jenis) => {
      const count = counts[jenis];
      const pct = total > 0 ? (count / total) * 100 : 0;
      const startPct = cumulativePct;
      cumulativePct += pct;
      return {
        jenis,
        count,
        pct,
        startPct,
        color: CERT_DONUT_COLORS[jenis] || '#38bdf8',
      };
    });

    return {
      total,
      slices,
      activeSlices: slices.filter((s) => s.count > 0),
    };
  }, [items]);

  const size = 132;
  const strokeWidth = 28;
  const center = size / 2;
  const radius = center - strokeWidth / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`cert-donut-card ${minimized ? 'is-minimized' : ''}`}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.45rem',
          marginBottom: minimized ? 0 : '0.45rem',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: '#f8fafc',
              lineHeight: 1.2,
            }}
          >
            Jenis Sertifikasi
          </div>
          <div style={{ fontSize: '0.64rem', color: '#94a3b8', marginTop: '0.1rem' }}>
            {scopeLabel} • <strong style={{ color: '#5eead4' }}>{chartStats.total} data</strong>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMinimized((m) => !m)}
          style={{
            background: 'rgba(30, 41, 59, 0.85)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            borderRadius: '0.35rem',
            color: '#cbd5e1',
            fontSize: '0.65rem',
            padding: '0.15rem 0.4rem',
            cursor: 'pointer',
          }}
        >
          {minimized ? 'Buka' : '−'}
        </button>
      </div>

      {!minimized && (
        <>
          {chartStats.total === 0 ? (
            <div
              style={{
                padding: '0.85rem 0.4rem',
                textAlign: 'center',
                fontSize: '0.68rem',
                color: '#64748b',
                border: '1px dashed rgba(148, 163, 184, 0.18)',
                borderRadius: '0.5rem',
              }}
            >
              Belum ada data sertifikasi
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
              <div
                style={{
                  position: 'relative',
                  width: `${size}px`,
                  height: `${size}px`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                  <g transform={`rotate(-90 ${center} ${center})`}>
                    {chartStats.activeSlices.map((slice) => {
                      const dashLength = (slice.pct / 100) * circumference;
                      const dashOffset = -((slice.startPct / 100) * circumference);
                      const isSelected = activeCertType === slice.jenis;
                      const isDimmed =
                        activeCertType !== 'all' && activeCertType !== slice.jenis;

                      return (
                        <circle
                          key={slice.jenis}
                          r={radius}
                          cx={center}
                          cy={center}
                          fill="transparent"
                          stroke={slice.color}
                          strokeWidth={isSelected ? strokeWidth + 3 : strokeWidth}
                          strokeDasharray={`${dashLength} ${circumference}`}
                          strokeDashoffset={dashOffset}
                          opacity={isDimmed ? 0.35 : 1}
                          style={{ cursor: 'pointer' }}
                          onClick={() => onSelectCertType(slice.jenis)}
                        />
                      );
                    })}
                  </g>
                </svg>

                <div
                  style={{
                    position: 'absolute',
                    pointerEvents: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                  }}
                >
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#f8fafc' }}>
                    {chartStats.total}
                  </span>
                  <span style={{ fontSize: '0.58rem', color: '#94a3b8' }}>Total</span>
                </div>
              </div>

              <div
                style={{
                  width: '100%',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '0.25rem',
                }}
              >
                {chartStats.slices.map((slice) => {
                  const isSelected = activeCertType === slice.jenis;
                  return (
                    <button
                      key={slice.jenis}
                      type="button"
                      onClick={() => onSelectCertType(slice.jenis)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.2rem',
                        padding: '0.2rem 0.32rem',
                        borderRadius: '0.35rem',
                        border: isSelected
                          ? `1px solid ${slice.color}`
                          : '1px solid rgba(148, 163, 184, 0.14)',
                        backgroundColor: isSelected
                          ? 'rgba(30, 41, 59, 0.95)'
                          : 'rgba(15, 23, 42, 0.75)',
                        color: '#f8fafc',
                        cursor: 'pointer',
                        fontSize: '0.6rem',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.22rem', minWidth: 0 }}>
                        <span
                          style={{
                            width: '0.45rem',
                            height: '0.45rem',
                            borderRadius: '999px',
                            backgroundColor: slice.color,
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {slice.jenis}
                        </span>
                      </span>
                      <span style={{ fontWeight: 700 }}>{slice.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function RegionFocusModal({
  regionKey,
  onClose,
  items,
  selectedId,
  onSelectMarker,
}: {
  regionKey: string | null;
  onClose: () => void;
  items: MapWilayahRecord[];
  selectedId: string | null;
  onSelectMarker: (id: string | null) => void;
}) {
  const [hoveredItem, setHoveredItem] = useState<MapWilayahRecord | null>(null);

  const modalData = useMemo(() => {
    if (!regionKey) return null;

    const collection = baliGeoJson as unknown as GeoCollectionData;
    const allFeatures = Array.isArray(collection?.features) ? collection.features : [];
    const matchedFeatures = allFeatures.filter(
      (f) => getRegionKey(extractFeatureLabel(f.properties)) === regionKey
    );

    if (matchedFeatures.length === 0) return null;

    const regionLabel =
      BALI_REGENCIES.find((r) => getRegionKey(r) === regionKey) ||
      extractFeatureLabel(matchedFeatures[0].properties);

    const width = 520;
    const height = 285;
    const padding = 22;

    const subCollection: GeoPermissibleObjects = {
      type: 'FeatureCollection',
      features: matchedFeatures,
    } as unknown as GeoPermissibleObjects;

    const projection = geoMercator().fitExtent(
      [
        [padding, padding],
        [width - padding, height - padding],
      ],
      subCollection
    );
    const pathGenerator = geoPath().projection(projection);
    const shapes = matchedFeatures.map((f) => pathGenerator(f.geometry) || '').filter(Boolean);
    const centroid = pathGenerator.centroid(subCollection);
    const fallbackPos: [number, number] =
      Array.isArray(centroid) && Number.isFinite(centroid[0]) && Number.isFinite(centroid[1])
        ? [centroid[0], centroid[1]]
        : [width / 2, height / 2];

    const regionItems = items.filter((r) => getRegionKey(r.regency_name) === regionKey);

    const markers = regionItems.map((r) => {
      const hasCoords = isValidBaliCoords(r.latitude, r.longitude);
      let pos: [number, number] | null = null;
      if (hasCoords) {
        const pt = projection([r.longitude!, r.latitude!]);
        if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) pos = [pt[0], pt[1]];
      }
      return {
        row: r,
        x: pos ? pos[0] : fallbackPos[0],
        y: pos ? pos[1] : fallbackPos[1],
        expiry: getExpiryInfo(r.valid_until),
      };
    });

    return { width, height, regionLabel, shapes, markers, totalCount: regionItems.length };
  }, [regionKey, items]);

  if (!regionKey || !modalData) return null;

  const selectedItem = modalData.markers.find((m) => m.row.id === selectedId)?.row || null;

  return (
    <div onClick={onClose} className="modal-backdrop" style={{ zIndex: 60 }}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-card"
        style={{ width: '100%', maxWidth: '500px', padding: '0.9rem 1rem' }}
      >
        <div className="modal-header" style={{ marginBottom: '0.5rem' }}>
          <div className="modal-header-left">
            <div className="modal-icon" style={{ width: '1.9rem', height: '1.9rem', fontSize: '0.9rem' }}>
              📍
            </div>
            <div>
              <h3 className="modal-title" style={{ fontSize: '0.95rem' }}>{modalData.regionLabel}</h3>
              <p className="modal-desc" style={{ fontSize: '0.7rem' }}>
                {modalData.totalCount} titik sertifikasi • Arahkan kursor atau klik titik
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="modal-close">×</button>
        </div>

        <div
          style={{
            position: 'relative',
            backgroundColor: '#090f1d',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            borderRadius: '0.65rem',
            overflow: 'hidden',
          }}
        >
          {hoveredItem && (() => {
            const hoverExpiry = getExpiryInfo(hoveredItem.valid_until);
            return (
              <div className="map-tooltip" style={{ top: '0.6rem', right: '0.6rem', maxWidth: '250px' }}>
                <div className="map-tooltip-name">{hoveredItem.notes || hoveredItem.regency_name}</div>
                {getCertificationType(hoveredItem) && (
                  <div style={{ fontSize: '0.7rem', color: '#38bdf8', fontWeight: 700 }}>
                    Jenis: {getCertificationType(hoveredItem)}
                  </div>
                )}
                {getCommodityScope(hoveredItem) && (
                  <div className="map-tooltip-count" style={{ fontSize: '0.74rem' }}>
                    {getCommodityScope(hoveredItem)}
                  </div>
                )}
                {getCertificationGrade(hoveredItem) && (
                  <div style={{ fontSize: '0.7rem', color: '#5eead4' }}>
                    Grade: {getCertificationGrade(hoveredItem)}
                  </div>
                )}
                <div style={{ fontSize: '0.69rem', color: hoverExpiry.color, fontWeight: 700 }}>
                  {hoverExpiry.label}
                </div>
              </div>
            );
          })()}

          <svg viewBox={`0 0 ${modalData.width} ${modalData.height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
            <g stroke="#0e1522" strokeWidth={1.6} strokeLinejoin="round">
              {modalData.shapes.map((d, i) => (
                <path key={i} d={d} fill={getOceanBlueShade(modalData.totalCount)} />
              ))}
            </g>
            {modalData.markers.map(({ row: r, x, y, expiry }) => {
              const isSelected = selectedId === r.id;
              return (
                <g
                  key={r.id}
                  transform={`translate(${x}, ${y})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectMarker(isSelected ? null : r.id)}
                  onMouseEnter={() => setHoveredItem(r)}
                  onMouseLeave={() => setHoveredItem(null)}
                >
                  <circle
                    r={isSelected ? 7.5 : 5.5}
                    fill={expiry.color}
                    stroke={isSelected ? '#ffffff' : '#090f1d'}
                    strokeWidth={isSelected ? 2 : 1.3}
                    className={expiry.blinkClass || undefined}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <div
          style={{
            marginTop: '0.6rem',
            padding: '0.5rem 0.75rem',
            borderRadius: '0.55rem',
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(148, 163, 184, 0.18)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            flexWrap: 'wrap',
          }}
        >
          {selectedItem ? (
            <>
              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#f8fafc' }}>
                  Dipilih: {selectedItem.notes || selectedItem.regency_name}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                  {formatDateId(selectedItem.valid_from)} – {formatDateId(selectedItem.valid_until)}
                </div>
              </div>
              {buildGoogleMapsUrl(selectedItem) && (
                <a
                  href={buildGoogleMapsUrl(selectedItem)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-mini btn-mini-edit"
                  style={{ textDecoration: 'none' }}
                >
                  Buka Google Maps
                </a>
              )}
            </>
          ) : (
            <div style={{ fontSize: '0.71rem', color: '#94a3b8' }}>
              Klik titik untuk membuka Google Maps.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function BaliAdminMapClient({
  rows,
  countByKey,
  firstRowByRegionKey,
  donutSourceRows,
  donutScopeLabel,
  filterCertType,
  filterRegencyKey,
  selectedId,
  lowLabel,
  highLabel,
  onToggleCertType,
  onSelectRegion,
  onSelectMarker,
}: {
  rows: MapWilayahRecord[];
  countByKey: Record<string, number>;
  firstRowByRegionKey: Record<string, MapWilayahRecord>;
  donutSourceRows: MapWilayahRecord[];
  donutScopeLabel: string;
  filterCertType: string;
  filterRegencyKey: string;
  selectedId: string | null;
  lowLabel: string;
  highLabel: string;
  onToggleCertType: (certType: string) => void;
  onSelectRegion: (key: string) => void;
  onSelectMarker: (id: string | null) => void;
}) {
  const [hoveredRow, setHoveredRow] = useState<MapWilayahRecord | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const movedDistanceRef = useRef(0);

  const geoRenderData = useMemo(() => {
    const collection = baliGeoJson as unknown as GeoCollectionData;
    const features = Array.isArray(collection?.features) ? collection.features : [];
    if (features.length === 0) {
      return {
        shapes: [] as Array<{ key: string; label: string; d: string }>,
        centroids: {} as Record<string, [number, number]>,
        projectPoint: null as ((lon: number, lat: number) => [number, number] | null) | null,
      };
    }

    const featureCollectionObj = {
      type: 'FeatureCollection',
      features,
    } as unknown as GeoPermissibleObjects;

    const projection = geoMercator().fitSize([SVG_WIDTH, SVG_HEIGHT], featureCollectionObj);
    const pathGenerator = geoPath().projection(projection);

    const shapes: Array<{ key: string; label: string; d: string }> = [];
    const centroids: Record<string, [number, number]> = {};

    for (const feature of features) {
      const label = extractFeatureLabel(feature.properties);
      const key = getRegionKey(label);
      const d = pathGenerator(feature.geometry) || '';
      if (d) shapes.push({ key, label, d });

      if (!centroids[key]) {
        const c = pathGenerator.centroid(feature.geometry);
        if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])) {
          centroids[key] = [c[0], c[1]];
        }
      }
    }

    const projectPoint = (lon: number, lat: number): [number, number] | null => {
      const pt = projection([lon, lat]);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return null;
      return [pt[0], pt[1]];
    };

    return { shapes, centroids, projectPoint };
  }, []);

  const mapMarkers = useMemo(() => {
    const markers: Array<{
      row: MapWilayahRecord;
      x: number;
      y: number;
      isExactCoord: boolean;
      expiry: MapExpiryInfo;
    }> = [];

    for (const r of rows) {
      const hasCoords = isValidBaliCoords(r.latitude, r.longitude) && !!geoRenderData.projectPoint;
      const key = getRegionKey(r.regency_name);
      const regionCount = countByKey[key] || 0;
      if (!hasCoords && regionCount <= 0) continue;

      let pos: [number, number] | null = null;
      if (hasCoords && geoRenderData.projectPoint) pos = geoRenderData.projectPoint(r.longitude!, r.latitude!);
      if (!pos) pos = geoRenderData.centroids[key] || null;
      if (!pos) continue;

      const rawExpiry = getExpiryInfo(r.valid_until);
      const isRegionFocused = filterRegencyKey !== 'all' && key === filterRegencyKey;

      markers.push({
        row: r,
        x: pos[0],
        y: pos[1],
        isExactCoord: hasCoords,
        expiry: { ...rawExpiry, blinkClass: isRegionFocused ? rawExpiry.blinkClass : '' },
      });
    }
    return markers;
  }, [rows, geoRenderData, countByKey, filterRegencyKey]);

  const handleZoomIn = () => setZoomScale((p) => Math.min(MAX_ZOOM, Number((p + ZOOM_STEP).toFixed(2))));
  const handleZoomOut = () =>
    setZoomScale((p) => {
      const next = Math.max(MIN_ZOOM, Number((p - ZOOM_STEP).toFixed(2)));
      if (next === MIN_ZOOM) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  const handleResetZoom = () => {
    setZoomScale(MIN_ZOOM);
    setPanOffset({ x: 0, y: 0 });
    dragOriginRef.current = null;
    setIsDragging(false);
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (zoomScale <= MIN_ZOOM) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    movedDistanceRef.current = 0;
    dragOriginRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
    setIsDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragOriginRef.current) return;
    const nextX = e.clientX - dragOriginRef.current.x;
    const nextY = e.clientY - dragOriginRef.current.y;
    movedDistanceRef.current = Math.hypot(nextX - panOffset.x, nextY - panOffset.y);
    setPanOffset({ x: nextX, y: nextY });
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    dragOriginRef.current = null;
    setIsDragging(false);
  };

  const wasDragged = () => movedDistanceRef.current > 5;
  const svgTransform = `translate(${SVG_WIDTH / 2 + panOffset.x}, ${SVG_HEIGHT / 2 + panOffset.y}) scale(${zoomScale}) translate(${-SVG_WIDTH / 2}, ${-SVG_HEIGHT / 2})`;
  const detailShrinkFactor = Math.pow(zoomScale, 1.15);

  return (
    <div className="map-panel" style={{ width: '100%' }}>
      <CertDonutOverlayCard
        items={donutSourceRows}
        scopeLabel={donutScopeLabel}
        activeCertType={filterCertType}
        onSelectCertType={onToggleCertType}
      />

      {hoveredRow && (() => {
        const hoverExpiry = getExpiryInfo(hoveredRow.valid_until);
        return (
          <div className="map-tooltip">
            <div className="map-tooltip-name">{hoveredRow.notes || hoveredRow.regency_name}</div>
            {getCertificationType(hoveredRow) && (
              <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700 }}>
                Jenis: {getCertificationType(hoveredRow)}
              </div>
            )}
            {getCommodityScope(hoveredRow) && (
              <div className="map-tooltip-count">{getCommodityScope(hoveredRow)}</div>
            )}
            {getCertificationGrade(hoveredRow) && (
              <div style={{ fontSize: '0.72rem', color: '#5eead4' }}>
                Grade: {getCertificationGrade(hoveredRow)}
              </div>
            )}
            <div style={{ fontSize: '0.72rem', color: hoverExpiry.color, fontWeight: 700 }}>
              Status: {hoverExpiry.label}
            </div>
          </div>
        );
      })()}

      <svg
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        className="map-svg"
        style={{
          width: '100%',
          height: 'auto',
          cursor: zoomScale > MIN_ZOOM ? (isDragging ? 'grabbing' : 'grab') : 'default',
          touchAction: zoomScale > MIN_ZOOM ? 'none' : 'pan-y',
          userSelect: 'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <g transform={svgTransform} style={{ transition: isDragging ? 'none' : 'transform 0.12s ease-out' }}>
          <g stroke="#0e1522" strokeWidth={1.5 / Math.sqrt(zoomScale)} strokeLinejoin="round">
            {geoRenderData.shapes.map((shape, idx) => {
              const val = countByKey[shape.key] ?? 0;
              const matchRow = firstRowByRegionKey[shape.key] || null;
              const isSelected = matchRow && selectedId === matchRow.id;
              const dimmedByFilter = filterRegencyKey !== 'all' && shape.key !== filterRegencyKey;
              return (
                <path
                  key={`${shape.key}-${idx}`}
                  d={shape.d}
                  fill={getOceanBlueShade(val)}
                  opacity={dimmedByFilter ? 0.22 : selectedId && !isSelected ? 0.45 : 1}
                  style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                  onClick={() => {
                    if (!wasDragged()) onSelectRegion(shape.key);
                  }}
                  onMouseEnter={() =>
                    setHoveredRow(
                      matchRow || {
                        id: shape.key,
                        regency_name: shape.label,
                        vessel_count: 0,
                        location_label: 'Provinsi Bali',
                        notes: '',
                        updated_at: '',
                      }
                    )
                  }
                  onMouseLeave={() => setHoveredRow(null)}
                />
              );
            })}
          </g>

          {mapMarkers.map(({ row: r, x, y, isExactCoord, expiry }) => {
            const active = selectedId === r.id;
            const radius = Math.max(1.2, (active ? 7.2 : isExactCoord ? 5.2 : 4.8) / detailShrinkFactor);
            return (
              <g
                key={r.id}
                transform={`translate(${x}, ${y})`}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  if (!wasDragged()) onSelectMarker(active ? null : r.id);
                }}
                onMouseEnter={() => setHoveredRow(r)}
                onMouseLeave={() => setHoveredRow(null)}
              >
                <circle
                  r={radius}
                  fill={expiry.color}
                  stroke={active ? '#ffffff' : '#0e1522'}
                  strokeWidth={Math.max(0.35, (active ? 1.6 : 1.15) / detailShrinkFactor)}
                  className={expiry.blinkClass || undefined}
                />
              </g>
            );
          })}
        </g>
      </svg>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            borderRadius: '0.5rem',
            padding: '0.25rem',
          }}
        >
          <button type="button" onClick={handleZoomOut} disabled={zoomScale <= MIN_ZOOM} className="btn-mini btn-mini-edit">
            −
          </button>
          <span style={{ fontSize: '0.72rem', color: '#e2e8f0', minWidth: '2.5rem', textAlign: 'center' }}>
            {Math.round(zoomScale * 100)}%
          </span>
          <button type="button" onClick={handleZoomIn} disabled={zoomScale >= MAX_ZOOM} className="btn-mini btn-mini-edit">
            +
          </button>
          {zoomScale > MIN_ZOOM && (
            <button type="button" onClick={handleResetZoom} className="btn-mini btn-mini-delete">
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="map-legend">
        <div className="legend-scale">
          <span>{lowLabel}</span>
          <span className="legend-swatch" style={{ backgroundColor: '#24334a' }} />
          <span className="legend-swatch" style={{ backgroundColor: '#38bdf8' }} />
          <span className="legend-swatch" style={{ backgroundColor: '#0ea5e9' }} />
          <span className="legend-swatch" style={{ backgroundColor: '#0284c7' }} />
          <span className="legend-swatch" style={{ backgroundColor: '#0369a1' }} />
          <span>{highLabel}</span>
        </div>
        <div className="legend-scale" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <span><span className="legend-dot" style={{ backgroundColor: '#10b981' }} /> &gt; 3 bln</span>
          <span><span className="legend-dot" style={{ backgroundColor: '#facc15' }} /> ≤ 2 bln</span>
          <span><span className="legend-dot" style={{ backgroundColor: '#ef4444' }} /> ≤ 1 bln</span>
        </div>
      </div>
    </div>
  );
}