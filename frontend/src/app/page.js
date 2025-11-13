"use client";

import { useEffect, useState, useRef } from "react";
import axios from "axios";
import { saveAs } from "file-saver";
import Papa from "papaparse";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { motion, AnimatePresence } from "framer-motion";

import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "../components/ui/select";
import { Checkbox } from "../components/ui/checkbox";
import { Separator } from "../components/ui/separator";

// Recharts
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";

// Leaflet
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import dynamic from "next/dynamic";

const CEMap = dynamic(() => import("@/components/CEMap"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[260px] bg-gray-100 text-gray-500">
      Loading map…
    </div>
  ),
});

const API_BASE = "http://localhost:8000";

/* -------------------------
   Main Page Component
   ------------------------- */
export default function Page() {
  // basic model inputs
  const [locations, setLocations] = useState([]);
  const [sqft, setSqft] = useState(1000);
  const [bath, setBath] = useState(2);
  const [bhk, setBhk] = useState(2);
  const [location, setLocation] = useState("");

  // CE fields
  const [buildingAge, setBuildingAge] = useState(5);
  const [quality, setQuality] = useState("B");
  const [floor, setFloor] = useState(1);
  const [totalFloors, setTotalFloors] = useState(3);
  const [lift, setLift] = useState(true);
  const [parking, setParking] = useState(true);
  const [powerBackup, setPowerBackup] = useState(false);
  const [waterSupply, setWaterSupply] = useState("BWSSB");
  const [renovated, setRenovated] = useState(false);

  // soil/foundation simulation
  const [soilType, setSoilType] = useState("Alluvial");
  const [foundationType, setFoundationType] = useState("Isolated Footing");

  // UI state
  const [result, setResult] = useState(null);
  const [constructionCost, setConstructionCost] = useState(null);
  const [loading, setLoading] = useState(false);
  const [dark, setDark] = useState(false);
  const resultRef = useRef();

  // chart data (history / sample)
  const [history, setHistory] = useState([]);

  // sample heatmap points (Koramangala, Whitefield, MG Road, Jayanagar)
  const heatPoints = [
    { id: "kp1", name: "Koramangala", lat: 12.9352, lng: 77.6245, demand: 92 },
    { id: "wf1", name: "Whitefield", lat: 12.9699, lng: 77.749, demand: 84 },
    { id: "mg1", name: "MG Road", lat: 12.9719, lng: 77.5946, demand: 96 },
    { id: "j1", name: "Jayanagar", lat: 12.9279, lng: 77.583, demand: 78 },
  ];

  // fix duplicate key bug: ensure keys use index + value when mapping
  useEffect(() => {
    axios
      .get(`${API_BASE}/locations`)
      .then((res) => {
        // normalize: ensure unique non-empty keys
        const locs = (res.data.locations || []).map((l, i) => ({
          id: `${l || "loc"}_${i}`,
          name: l,
        }));
        setLocations(locs);
        if (locs.length > 0) setLocation(locs[0].name);
      })
      .catch(() => {
        setLocations([]);
      });
  }, []);

  // dark mode toggling: set body class for global styles
  useEffect(() => {
    const body = document.body;
    if (dark) body.classList.add("dark");
    else body.classList.remove("dark");
  }, [dark]);

  // helper: soil/foundation multiplier logic (simple deterministic mapping)
  const getSoilFoundationMultiplier = () => {
    // soil base multipliers (affects price by +/-)
    const soilMap = {
      Alluvial: 1.0,
      "Red Soil": 0.98,
      "Black Cotton": 0.92, // expansive -> more cost
      Laterite: 0.97,
      Rocky: 1.05,
    };
    // foundation multipliers
    const foundationMap = {
      "Isolated Footing": 1.0,
      "Raft Foundation": 1.08,
      "Pile Foundation": 1.18,
      "Combined Footing": 1.05,
    };
    const sm = soilMap[soilType] || 1.0;
    const fm = foundationMap[foundationType] || 1.0;
    return +(sm * fm).toFixed(3);
  };

  const handlePredict = async () => {
    setLoading(true);
    setResult(null);
    setConstructionCost(null);

    try {
      // call ML backend
      const payload = {
        sqft,
        bath,
        bhk,
        location,
        building_age: buildingAge,
        quality,
        floor,
        total_floors: totalFloors,
        lift,
        parking,
        power_backup: powerBackup,
        water_supply: waterSupply,
        renovated,
      };
      const res = await axios.post(`${API_BASE}/predict`, payload);
      const base = res.data;

      // apply soil/foundation multiplier on top (post-hoc adjustment)
      const sfMult = getSoilFoundationMultiplier();
      const finalWithSoil = +(
        base.final_estimated_price_lakhs * sfMult
      ).toFixed(2);

      // attach soil/foundation effect to response
      const enriched = {
        ...base,
        soil_foundation_multiplier: sfMult,
        final_with_soil_lakhs: finalWithSoil,
      };

      setResult(enriched);

      // add to local history for chart (timestamp)
      setHistory((prev) => {
        const entry = {
          time: new Date().toLocaleTimeString(),
          base: base.base_prediction_lakhs,
          final: enriched.final_with_soil_lakhs,
        };
        return [entry, ...prev].slice(0, 20);
      });

      // construction cost
      const costRes = await axios.post(`${API_BASE}/construction_cost`, {
        built_up_area_sqft: sqft,
        num_floors: totalFloors,
        quality,
      });
      setConstructionCost(costRes.data);
    } catch (err) {
      console.error(err);
      alert("Prediction failed — check backend.");
    } finally {
      setLoading(false);
    }
  };

  /* -----------------------
     BOQ Generator
     ----------------------- */
  const generateBOQ = () => {
    // Very simple BOQ based on sqft + quality
    const rates = { A: 1800, B: 1400, C: 1000 }; // per sqft approx for materials
    const rate = rates[quality] || 1400;

    const boqItems = [
      {
        item: "Earthwork & Foundation",
        qty: (sqft * 0.05).toFixed(2),
        unit: "cuft",
        rate: Math.round(rate * 0.12),
      },
      { item: "Superstructure (Walls + Slab)", qty: sqft, unit: "sqft", rate },
      {
        item: "Plaster & Finishes",
        qty: sqft * 0.8,
        unit: "sqft",
        rate: Math.round(rate * 0.25),
      },
      {
        item: "Sanitary & Plumbing",
        qty: 1,
        unit: "set",
        rate: Math.round(rate * 0.1 * sqft),
      },
      {
        item: "Electrical & MEP",
        qty: 1,
        unit: "set",
        rate: Math.round(rate * 0.12 * sqft),
      },
    ];

    // compute cost per line and total
    const withCost = boqItems.map((it, idx) => {
      const total = Number((it.qty * it.rate).toFixed(2));
      return { id: `boq_${idx}`, ...it, total };
    });

    const totalCost = withCost.reduce((s, i) => s + i.total, 0);
    return { items: withCost, totalCost, rateUsed: rate };
  };

  const downloadBOQCSV = () => {
    const boq = generateBOQ();
    const csv = Papa.unparse(boq.items.map(({ id, ...rest }) => rest));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    saveAs(blob, `BOQ_${new Date().toISOString()}.csv`);
  };

  /* -----------------------
     Export PDF
     ----------------------- */
  const exportPdf = async () => {
    if (!resultRef.current) return;
    const node = resultRef.current;
    const canvas = await html2canvas(node, { scale: 2 });
    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "pt",
      format: "a4",
    });
    const imgProps = pdf.getImageProperties(imgData);
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
    pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
    pdf.save(`Valuation_${new Date().toISOString()}.pdf`);
  };

  /* -----------------------
     Helper: CSV download of history
     ----------------------- */
  const downloadHistoryCSV = () => {
    const csv = Papa.unparse(history);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    saveAs(blob, `valuation_history_${new Date().toISOString()}.csv`);
  };

  /* -----------------------
     Animated Loader JSX
     ----------------------- */
  const Loader = () => (
    <div className='flex items-center gap-3'>
      <svg className='w-12 h-12' viewBox='0 0 100 100' fill='none' aria-hidden>
        {/* simple excavator arm animation */}
        <motion.g
          animate={{ rotate: [0, -8, 0] }}
          transition={{ repeat: Infinity, duration: 1.2 }}>
          <rect x='20' y='40' width='60' height='20' rx='4' fill='#1E3A8A' />
          <rect x='30' y='30' width='10' height='20' rx='2' fill='#FACC15' />
        </motion.g>
      </svg>
      <div>
        <div className='font-semibold'>Crunching numbers</div>
        <div className='text-sm text-gray-500'>
          Applying CE adjustments & predicting
        </div>
      </div>
    </div>
  );

  /* -----------------------
     Render
     ----------------------- */
  return (
    <main className='max-w-6xl mx-auto p-8 space-y-6'>
      {/* header */}
      <div className='flex items-start justify-between'>
        <div>
          <h1 className='text-3xl font-bold text-[#1E3A8A]'>
            🏗 Bangalore CE Price Estimator
          </h1>
          <p className='text-sm text-muted-foreground'>
            ML model + Civil-engineering adjustments, BOQ, map & export.
          </p>
        </div>

        <div className='flex items-center gap-3'>
          <div className='flex items-center gap-2'>
            <label className='text-sm'>Dark</label>
            <input
              type='checkbox'
              checked={dark}
              onChange={(e) => setDark(e.target.checked)}
              className='toggle'
            />
          </div>
        </div>
      </div>

      {/* top grid */}
      <div className='grid grid-cols-1 lg:grid-cols-3 gap-6'>
        {/* Form column */}
        <div className='col-span-2 space-y-4'>
          {/* Property card */}
          <Card>
            <CardHeader>
              <CardTitle>Property</CardTitle>
            </CardHeader>
            <CardContent>
              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <Label>Total Sqft</Label>
                  <Input
                    type='number'
                    value={sqft}
                    onChange={(e) => setSqft(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label>Bathrooms</Label>
                  <Input
                    type='number'
                    value={bath}
                    onChange={(e) => setBath(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label>BHK</Label>
                  <Input
                    type='number'
                    value={bhk}
                    onChange={(e) => setBhk(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label>Location</Label>
                  <Select
                    value={location}
                    onValueChange={(v) => setLocation(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((loc) => (
                        <SelectItem key={loc.id} value={loc.name}>
                          {loc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* CE & Soil card */}
          <Card>
            <CardHeader>
              <CardTitle>Civil Engineering Inputs</CardTitle>
            </CardHeader>
            <CardContent>
              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <Label>Building Age (years)</Label>
                  <Input
                    type='number'
                    value={buildingAge}
                    onChange={(e) => setBuildingAge(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label>Quality</Label>
                  <Select value={quality} onValueChange={setQuality}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='A'>A - High</SelectItem>
                      <SelectItem value='B'>B - Standard</SelectItem>
                      <SelectItem value='C'>C - Low</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Floor (unit)</Label>
                  <Input
                    type='number'
                    value={floor}
                    onChange={(e) => setFloor(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label>Total Floors</Label>
                  <Input
                    type='number'
                    value={totalFloors}
                    onChange={(e) => setTotalFloors(Number(e.target.value))}
                  />
                </div>

                <div className='flex items-center gap-2'>
                  <Checkbox checked={lift} onCheckedChange={setLift} />
                  <Label>Lift</Label>
                </div>
                <div className='flex items-center gap-2'>
                  <Checkbox checked={parking} onCheckedChange={setParking} />
                  <Label>Parking</Label>
                </div>

                <div className='flex items-center gap-2'>
                  <Checkbox
                    checked={powerBackup}
                    onCheckedChange={setPowerBackup}
                  />
                  <Label>Power Backup</Label>
                </div>
                <div className='flex items-center gap-2'>
                  <Checkbox
                    checked={renovated}
                    onCheckedChange={setRenovated}
                  />
                  <Label>Renovated</Label>
                </div>

                <div>
                  <Label>Water Supply</Label>
                  <Select value={waterSupply} onValueChange={setWaterSupply}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='BWSSB'>BWSSB</SelectItem>
                      <SelectItem value='Borewell'>Borewell</SelectItem>
                      <SelectItem value='Tanker'>Tanker</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Soil Type</Label>
                  <Select value={soilType} onValueChange={setSoilType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='Alluvial'>Alluvial</SelectItem>
                      <SelectItem value='Red Soil'>Red Soil</SelectItem>
                      <SelectItem value='Black Cotton'>Black Cotton</SelectItem>
                      <SelectItem value='Laterite'>Laterite</SelectItem>
                      <SelectItem value='Rocky'>Rocky</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Foundation Type</Label>
                  <Select
                    value={foundationType}
                    onValueChange={setFoundationType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='Isolated Footing'>
                        Isolated Footing
                      </SelectItem>
                      <SelectItem value='Raft Foundation'>
                        Raft Foundation
                      </SelectItem>
                      <SelectItem value='Pile Foundation'>
                        Pile Foundation
                      </SelectItem>
                      <SelectItem value='Combined Footing'>
                        Combined Footing
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Actions */}
          <div className='flex items-center gap-3'>
            <Button onClick={handlePredict} disabled={loading}>
              {loading ? "Working..." : "Predict Price"}
            </Button>
            <Button
              variant='outline'
              onClick={() => {
                const boq = generateBOQ();
                downloadBOQCSV();
              }}>
              Download BOQ CSV
            </Button>

            <Button variant='ghost' onClick={() => downloadHistoryCSV()}>
              Export History
            </Button>

            {loading && <LoaderInline />}
          </div>
        </div>

        {/* Right column: charts, map, result */}
        <div className='space-y-4'>
          {/* small charts */}
          <Card>
            <CardHeader>
              <CardTitle>Demand & Price Trend</CardTitle>
            </CardHeader>
            <CardContent style={{ height: 240 }}>
              <ResponsiveContainer width='100%' height='100%'>
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray='3 3' />
                  <XAxis dataKey='time' />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line
                    type='monotone'
                    dataKey='base'
                    stroke='#1E3A8A'
                    name='Base (L)'
                  />
                  <Line
                    type='monotone'
                    dataKey='final'
                    stroke='#10B981'
                    name='Final (L)'
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* heatmap */}
                   <CardHeader><CardTitle>Area Heatmap (sample)</CardTitle></CardHeader>
          <CardContent>
            <CEMap points={heatPoints} />
          </CardContent>
   

          {/* result card */}
          <div ref={resultRef}>
            <AnimatePresence>
              {result && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}>
                  <Card className='bg-green-50'>
                    <CardHeader>
                      <CardTitle>Valuation Summary</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className='space-y-2'>
                        <div className='flex justify-between'>
                          <span className='text-sm text-gray-700'>
                            Base ML Prediction
                          </span>
                          <span className='font-semibold'>
                            ₹ {result.base_prediction_lakhs} Lakhs
                          </span>
                        </div>

                        <div className='flex justify-between'>
                          <span className='text-sm text-gray-700'>
                            CE Adjusted Price
                          </span>
                          <span className='font-semibold'>
                            ₹ {result.final_estimated_price_lakhs} Lakhs
                          </span>
                        </div>

                        <div className='flex justify-between'>
                          <span className='text-sm text-gray-700'>
                            Soil/Foundation Mult.
                          </span>
                          <span className='font-semibold'>
                            {result.soil_foundation_multiplier}
                          </span>
                        </div>

                        <div className='flex justify-between'>
                          <span className='text-sm text-gray-700'>
                            Final w/ Soil
                          </span>
                          <span className='font-bold text-lg'>
                            ₹ {result.final_with_soil_lakhs} Lakhs
                          </span>
                        </div>

                        <Separator />

                        <div className='grid grid-cols-2 gap-2 text-sm'>
                          <div>
                            <div className='text-xs text-muted-foreground'>
                              Floor factor
                            </div>
                            <div className='font-medium'>
                              {result.applied_adjustments.floor_factor}
                            </div>
                          </div>
                          <div>
                            <div className='text-xs text-muted-foreground'>
                              Amenity factor
                            </div>
                            <div className='font-medium'>
                              {result.applied_adjustments.amenity_factor}
                            </div>
                          </div>
                          <div>
                            <div className='text-xs text-muted-foreground'>
                              Quality mult.
                            </div>
                            <div className='font-medium'>
                              {result.applied_adjustments.quality_multiplier}
                            </div>
                          </div>
                          <div>
                            <div className='text-xs text-muted-foreground'>
                              Dep. rate/yr
                            </div>
                            <div className='font-medium'>
                              {
                                result.applied_adjustments
                                  .depreciation_rate_per_year
                              }
                            </div>
                          </div>
                        </div>

                        <Separator />

                        <div className='flex gap-2'>
                          <Button onClick={() => exportPdf()}>
                            Export PDF
                          </Button>
                          <Button
                            variant='outline'
                            onClick={() => {
                              const boq = generateBOQ();
                              downloadBOQCSV();
                            }}>
                            Download BOQ
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </main>
  );
}

/* -------------------------
   Small UI helpers
   ------------------------- */

function LoaderInline() {
  return (
    <div className='flex items-center gap-3 text-sm text-gray-600'>
      <div
        className='w-8 h-8 rounded-full border-4 border-t-transparent animate-spin'
        style={{ borderColor: "#1E3A8A" }}
      />
      <div>Processing CE adjustments…</div>
    </div>
  );
}

/* Reusable components (Label and Input wrappers already used from shadcn) */
function generateBOQ() {
  // replicate logic from page for export usage
  // This will be overridden by real generateBOQ in main scope if needed
  return { items: [], totalCost: 0 };
}

/* -------------------------
   Notes:
   - This is front-end only: backend endpoints remain the same.
   - Unique key fix: the locations array maps to objects with `id` and `name` and SelectItem uses key={loc.id}
   - For production, add server-side validation, CORS, HTTPS and rate-limiting.
-------------------------- */
