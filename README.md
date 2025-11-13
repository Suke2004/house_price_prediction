# 🏗️ **Bangalore House Price Estimator — CE Enhanced (ML + Civil Engineering Intelligence)**

A full-stack application that predicts **Bangalore house prices using ML**, enhanced with **civil engineering parameters**, **construction cost analysis**, **BOQ generator**, **soil & foundation adjustments**, **interactive heatmaps**, and **valuation PDF export** — all wrapped in a clean, modern **Next.js + shadcn UI** frontend.

This system simulates what **real estate valuers, civil engineers, and quantity surveyors** use in practice.

---

## 🚀 **Key Features**

### 🔹 **1. Machine Learning–Based Price Prediction**

* Predicts Bangalore house prices using trained ML model (`model.pkl`)
* One-hot encoded locations, sqft, BHK, bathrooms

### 🔹 **2. Civil Engineering Adjustment Engine**

Automatically adjusts ML prices using CE factors:

* Building age depreciation
* Construction quality grade (A/B/C)
* Floor factor
* Lift, parking & power backup effects
* Water supply scoring
* Renovation bonus
* Soil type influence
* Foundation type multiplier
* Amenity factor weighting
* Structural life estimation

### 🔹 **3. Construction Cost Estimator (CPWD-style)**

* Built-up area × quality-based rate
* Multi-floor factor
* Produces final cost in INR Lakhs

### 🔹 **4. BOQ (Bill of Quantities) Auto-Generator**

* Computes quantities for:

  * Foundation
  * Superstructure
  * Plaster & finishes
  * Plumbing
  * Electrical
* Export as CSV

### 🔹 **5. PDF Export**

* Entire valuation summary exported as a professional PDF
* Includes ML prediction, CE adjustments, structural life, BOQ

### 🔹 **6. Bangalore Locality Heatmap**

* Powered by Leaflet + react-leaflet
* Sample demand heatmap for major Bangalore areas
* Dynamic marker sizing + color-coded demand intensity

### 🔹 **7. Beautiful Next.js UI (shadcn + Tailwind)**

* Professional CE-themed design
* Responsive layout
* Charts using Recharts
* Animated loader (excavator)
* Smooth framer-motion animations
* Dark mode support

### 🔹 **8. Modern Architecture**

* **Flask backend** for ML inference
* **Next.js frontend** for UI
* Clean endpoints & modular components

---

## 🏛️ **Tech Stack**

### **Backend**

* Python 3.x
* Flask
* joblib
* numpy
* CORS enabled

### **Frontend**

* Next.js 14 (App Router)
* React
* shadcn/ui
* TailwindCSS
* Recharts
* Framer Motion
* React Leaflet (no SSR)
* jsPDF + html2canvas
* PapaParse + FileSaver

---

## 📁 **Project Structure**

```
bangalore-price-estimator/
│
├── backend/
│   ├── app.py
│   ├── model.pkl
│   ├── columns.json
│   ├── requirements.txt
│
└── frontend/
    ├── src/
    │   ├── app/
    │   │   ├── page.js
    │   │   └── layout.js
    │   ├── components/
    │   │   └── CEMap.js
    │   └── styles/
    ├── package.json
    ├── next.config.js
    └── tailwind.config.js
```

---

## ⚙️ **Backend Setup**

### 1️⃣ Create virtual environment (recommended)

```bash
cd backend
uv venv --python=3.11
source venv/bin/activate   # Linux/Mac
venv\Scripts\activate      # Windows
```

### 2️⃣ Install dependencies

```bash
uv pip install -r requirements.txt
```

### 3️⃣ Run the Flask server

```bash
uv run app.py
```

Backend runs on:

```
http://localhost:8000
```

---

## 🖥️ **Frontend Setup**

```bash
cd frontend
pnpm install
```

Install shadcn/ui components if not already initialized:

```bash
npx shadcn init
```

### Install required packages:

```bash
pnpm install framer-motion recharts leaflet react-leaflet jspdf html2canvas file-saver papaparse
```

### Run Next.js

```bash
pnpm run dev
```

Frontend runs on:

```
http://localhost:3000
```

---

## 🌍 **API Endpoints**

### 🔹 `POST /predict`

**Purpose:** ML price + CE adjustments

**Request:**

```json
{
  "sqft": 1200,
  "bath": 2,
  "bhk": 2,
  "location": "Whitefield",
  "building_age": 5,
  "quality": "B",
  "floor": 2,
  "total_floors": 5,
  "lift": true,
  "parking": true,
  "power_backup": false,
  "water_supply": "BWSSB",
  "renovated": false
}
```

**Response Includes:**

* ML base
* CE adjusted price
* Soil/foundation effect
* Structural life
* Adjustment breakdown

---

### 🔹 `POST /construction_cost`

Returns CPWD-style construction estimate.

### 🔹 `GET /locations`

Used to populate dropdown.

---

## 📊 **CE Dashboard Features**

The dashboard visualizes:

* Price over time (Line chart)
* CE adjustments
* Area heatmap (Leaflet)
* BOQ items (CSV export)

---

## 📘 **Bill of Quantities (BOQ)**

Auto-generated based on sqft & quality:

| Item           | Quantity   | Rate               | Total    |
| -------------- | ---------- | ------------------ | -------- |
| Foundation     | 5% of sqft | CE adjusted        | computed |
| Superstructure | 100%       | depends on quality | computed |

Export:

✔ CSV
✔ PDF as part of valuation export

---

## 📄 **Valuation PDF Export**

Exports a professional PDF containing:

* Project header
* Property details
* ML prediction
* CE adjustments
* Soil/foundation summary
* Final price
* BOQ snapshot

Uses **html2canvas + jsPDF**.

---

## 🗺️ **Heatmap**

Uses sample Bangalore locations:

* Koramangala
* Whitefield
* MG Road
* Jayanagar

Each marker shows CE-demand %.
Fully pluggable with your own demand dataset.

---

## 🌙 **Dark Mode**

Enabled via:

```js
<body class="dark">
```

React toggle switches theme during runtime.

---

## 🙌 **Credits**

Developed by: **Sukesh Reddy**
Machine Learning Model: Bangalore Housing Dataset
Frontend UI: shadcn, Tailwind, Recharts
Maps: Leaflet / OSM
