from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import numpy as np
import json
import math

app = Flask(__name__)
CORS(app)

# --- Load model + columns ---
# Make sure model.pkl and columns.json are in the same folder
MODEL_PATH = "model.pkl"
COLUMNS_PATH = "columns.json"

try:
    model = joblib.load(MODEL_PATH)
except Exception as e:
    raise RuntimeError(f"Failed to load model from {MODEL_PATH}: {e}")

try:
    with open(COLUMNS_PATH, "r") as f:
        data_columns = json.load(f)["data_columns"]
except Exception as e:
    raise RuntimeError(f"Failed to load columns from {COLUMNS_PATH}: {e}")

# Helper: get location list (assumes first 3 columns = sqft, bath, bhk)
LOCATION_COLUMNS = data_columns[3:]

# Quality multipliers
QUALITY_MAP = {"A": 1.15, "B": 1.00, "C": 0.90}

# Water supply multiplier mapping (simple)
WATER_MAP = {
    "BWSSB": 1.05,   # municipal supply - preferred
    "Borewell": 0.98,
    "Tanker": 0.95,
    "Unknown": 1.00
}

@app.route("/locations", methods=["GET"])
def locations():
    return jsonify({"locations": LOCATION_COLUMNS})

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})

def safe_float(x, default=0.0):
    try:
        return float(x)
    except Exception:
        return default

def compute_structural_life(age_years, quality_grade, renovated=False):
    # base life for RCC building
    base_life = 80.0
    # depreciation by age and quality
    age_penalty = 0.8 * age_years   # reduction per year factor used earlier
    quality_penalty = 0.0
    if quality_grade == "A":
        quality_penalty = -2.0  # slight bonus for high quality
    elif quality_grade == "C":
        quality_penalty = 5.0   # worse quality reduces life
    rev_bonus = 5.0 if renovated else 0.0

    remaining = base_life - age_penalty + rev_bonus - quality_penalty
    if remaining < 0:
        remaining = 0.0
    return round(remaining, 1)


@app.route("/predict", methods=["POST"])
def predict_price():
    """
    Expected JSON:
    {
      "sqft": float,
      "bath": int,
      "bhk": int,
      "location": str,
      "building_age": int,
      "quality": "A"|"B"|"C",
      "floor": int,
      "total_floors": int,
      "lift": bool,
      "parking": bool,
      "power_backup": bool,
      "water_supply": "BWSSB"|"Borewell"|"Tanker"|"Unknown",
      "renovated": bool  # optional
    }
    """
    data = request.get_json(force=True) or {}

    # Required minimal fields fallback
    sqft = safe_float(data.get("sqft", 0.0))
    bath = safe_float(data.get("bath", 0.0))
    bhk  = safe_float(data.get("bhk", 0.0))
    location = data.get("location", "")

    # Civil engineering extras (optional)
    building_age = safe_float(data.get("building_age", 0.0))
    quality = data.get("quality", "B")
    floor = int(safe_float(data.get("floor", 0)))
    total_floors = int(safe_float(data.get("total_floors", 0)))
    lift = bool(data.get("lift", False))
    parking = bool(data.get("parking", False))
    power_backup = bool(data.get("power_backup", False))
    water_supply = data.get("water_supply", "Unknown")
    renovated = bool(data.get("renovated", False))

    # --- Build input for model ---
    try:
        input_arr = np.zeros(len(data_columns))
        input_arr[0] = sqft
        input_arr[1] = bath
        input_arr[2] = bhk

        if location in data_columns:
            loc_index = data_columns.index(location)
            input_arr[loc_index] = 1
        # else location absent -> no one-hot set; model will handle unknown location as zeros
    except Exception as e:
        return jsonify({"error": f"Failed preparing model input: {e}"}), 400

    # --- Model prediction (base price in lakhs) ---
    try:
        base_pred = model.predict([input_arr])[0]
        # Ensure numeric
        base_pred = float(base_pred)
    except Exception as e:
        return jsonify({"error": f"Model prediction failed: {e}"}), 500

    # Now apply civil-engineering adjustments (these are deterministic multipliers/adjustments)
    price = base_pred

    # 1) depreciation by building age: 0.5% per year (0.005)
    dep_rate = 0.005
    price_after_age = price * max(0.0, (1 - dep_rate * building_age))

    # 2) quality multiplier
    quality_mult = QUALITY_MAP.get(quality, 1.0)
    price_after_quality = price_after_age * quality_mult

    # 3) floor factor:
    # - If building has no lift and floor > 4, reduce because accessibility is poor
    # - Otherwise small increase per floor up to 10 floors
    if total_floors > 0 and not lift and floor > 4:
        floor_factor = 0.90  # -10%
    else:
        # +1% per floor (simple)
        floor_factor = 1.0 + (0.01 * min(floor, 10))

    price_after_floor = price_after_quality * floor_factor

    # 4) amenities score -> weighted simple mapping
    amenity_score = 0.0
    if lift:
        amenity_score += 5.0
    if parking:
        amenity_score += 10.0
    if power_backup:
        amenity_score += 8.0
    # water supply contribution
    amenity_score += (WATER_MAP.get(water_supply, 1.0) - 1.0) * 100.0

    # Convert amenity score to multiplier: capped reasonably
    amenity_factor = 1.0 + (amenity_score / 200.0)  # e.g., score 20 -> +10%
    price_after_amenities = price_after_floor * amenity_factor

    final_price = round(price_after_amenities, 2)

    # structural life estimator
    structural_life_years = compute_structural_life(building_age, quality, renovated)

    response = {
        "base_prediction_lakhs": round(base_pred, 2),
        "final_estimated_price_lakhs": final_price,
        "applied_adjustments": {
            "depreciation_rate_per_year": dep_rate,
            "building_age_years": building_age,
            "quality_multiplier": quality_mult,
            "floor_factor": round(floor_factor, 3),
            "amenity_factor": round(amenity_factor, 3)
        },
        "structural_life_years": structural_life_years
    }

    return jsonify(response)


@app.route("/construction_cost", methods=["POST"])
def construction_cost():
    """
    Simple construction cost estimator.
    Input:
    {
       "plot_area_sqft": float,
       "built_up_area_sqft": float,
       "num_floors": int,
       "quality": "A"|"B"|"C"
    }
    Returns construction cost estimate in lakhs.
    """
    data = request.get_json(force=True) or {}
    built_up = safe_float(data.get("built_up_area_sqft", 0.0))
    floors = int(safe_float(data.get("num_floors", 1)))
    quality = data.get("quality", "B")

    # CPWD style per sqft cost approximations (INR per sqft) — illustrative only
    # These are placeholder rates; you can substitute real indices if available.
    rate_map = {
        "A": 2700,   # high-quality construction
        "B": 2000,   # standard
        "C": 1500    # low-cost
    }
    rate = rate_map.get(quality, 2000)

    # rough cost
    cost_inr = built_up * rate
    # some extra percent for multi-floor services (MEP etc.)
    m_and_e_factor = 1.10 if floors > 1 else 1.0
    cost_inr *= m_and_e_factor

    cost_lakhs = round(cost_inr / 100000.0, 2)

    return jsonify({
        "built_up_area_sqft": built_up,
        "num_floors": floors,
        "quality": quality,
        "estimated_construction_cost_lakhs": cost_lakhs,
        "rate_per_sqft": rate
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=True)
