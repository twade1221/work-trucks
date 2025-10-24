import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
  setPersistence,
  inMemoryPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  addDoc,
  deleteDoc,
  onSnapshot,
  collection,
  query,
  Timestamp,
  setLogLevel,
} from 'firebase/firestore';
import {
  Truck,
  CheckCircle2,
  XCircle,
  Trash2,
  Layers,
  Beer,
  Loader2,
  MapPin, // Icon for stops
  X, // Icon for removing a pending stop
  Plus, // Icon for adding
} from 'lucide-react';

// --- Firebase Configuration ---
// This configuration is provided by the environment.
const firebaseConfig = typeof __firebase_config !== 'undefined'
  ? JSON.parse(__firebase_config)
  : { apiKey: "DEFAULT_API_KEY", authDomain: "DEFAULT_AUTH_DOMAIN", projectId: "DEFAULT_PROJECT_ID" };

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- Initialize Firebase ---
let app;
let auth;
let db;

try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  setLogLevel('Debug');
} catch (e) {
  console.error("Firebase initialization error:", e);
}

// --- Main App Component ---
export default function App() {
  // --- State Variables ---
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [trucks, setTrucks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // --- Form state ---
  const [newTruckName, setNewTruckName] = useState('');
  const [newTruckStops, setNewTruckStops] = useState([]);

  // State for the *current* stop being added to the list
  const [currentStopName, setCurrentStopName] = useState('');
  const [currentStopHasKegs, setCurrentStopHasKegs] = useState(false);
  const [currentStopHasLayerPallets, setCurrentStopHasLayerPallets] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Firestore collection path
  const truckCollectionPath = `/artifacts/${appId}/public/data/trucks`;

  // --- Authentication Effect ---
  useEffect(() => {
    if (!auth) return;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setUserId(user.uid);
        setIsAuthReady(true);
      } else {
        try {
          await setPersistence(auth, inMemoryPersistence);
          if (typeof __initial_auth_token !== 'undefined') {
            await signInWithCustomToken(auth, __initial_auth_token);
          } else {
            await signInAnonymously(auth);
          }
        } catch (e) {
          console.error("Authentication error:", e);
          setError("Failed to authenticate. Please refresh.");
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // --- Firestore Real-time Listener Effect ---
  useEffect(() => {
    if (!isAuthReady || !db) return;
    setIsLoading(true);
    const truckCollection = collection(db, truckCollectionPath);
    const q = query(truckCollection);

    const unsubscribe = onSnapshot(
      q,
      (querySnapshot) => {
        const trucksData = [];
        querySnapshot.forEach((doc) => {
          trucksData.push({ id: doc.id, ...doc.data() });
        });
        // Sort by creation time, newest first
        trucksData.sort((a, b) => 
          b.createdAt?.seconds - a.createdAt?.seconds || 0
        );
        setTrucks(trucksData);
        setIsLoading(false);
      },
      (err) => {
        console.error("Firestore snapshot error:", err);
        setError("Failed to load truck data. Please check console.");
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [isAuthReady, db]);

  // --- Event Handlers ---

  /**
   * Handles adding a stop to the local `newTruckStops` list (not Firestore).
   */
  const handleAddStopToList = () => {
    if (currentStopName.trim() === '') {
      setError('Stop name cannot be empty.');
      return;
    }
    setError(null);

    const newStop = {
      id: crypto.randomUUID(), // Temporary ID for React key
      name: currentStopName.trim(),
      hasKegs: currentStopHasKegs,
      hasLayerPallets: currentStopHasLayerPallets,
    };

    setNewTruckStops([...newTruckStops, newStop]);

    // Reset stop form
    setCurrentStopName('');
    setCurrentStopHasKegs(false);
    setCurrentStopHasLayerPallets(false);
  };

  /**
   * Removes a stop from the local `newTruckStops` list.
   */
  const handleRemoveStopFromList = (stopId) => {
    setNewTruckStops(newTruckStops.filter((stop) => stop.id !== stopId));
  };

  /**
   * Handles adding the new truck (with its stops) to Firestore.
   */
  const handleAddTruck = async (e) => {
    e.preventDefault();
    if (newTruckName.trim() === '') {
      setError('Truck name cannot be empty.');
      return;
    }
    if (isSubmitting || !db) return;

    setIsSubmitting(true);
    setError(null);

    // Remove the temporary 'id' property before saving to Firestore
    const stopsForFirestore = newTruckStops.map(({ id, ...rest }) => rest);

    try {
      await addDoc(collection(db, truckCollectionPath), {
        truckName: newTruckName.trim(),
        stops: stopsForFirestore,
        createdAt: Timestamp.now(),
      });

      // Reset main form
      setNewTruckName('');
      setNewTruckStops([]);
    } catch (err) {
      console.error('Error adding truck:', err);
      setError('Failed to add truck. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Handles removing a truck from Firestore.
   */
  const handleRemoveTruck = async (truckId) => {
    if (!db || !truckId || isSubmitting) return;
    setIsSubmitting(true);

    try {
      const truckDocRef = doc(db, truckCollectionPath, truckId);
      await deleteDoc(truckDocRef);
    } catch (err) {
      console.error('Error removing truck:', err);
      setError('Failed to remove truck. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Render ---
  return (
    <div className="bg-gray-100 font-sans">
      {/* Main content area */}
      {/* pb-16 for mobile to avoid footer, lg:pb-0 as panels will scroll */}
      <div className="flex flex-col lg:flex-row min-h-screen lg:h-screen pb-16 lg:pb-0">
        {/* --- Input Form Section (Left Side) --- */}
        {/* lg:pb-20 to add padding for the footer inside the scrolling area */}
        <div className="w-full lg:w-1/3 bg-white p-6 lg:p-8 shadow-lg lg:overflow-y-auto lg:pb-20">
          <header className="flex items-center space-x-3 mb-6">
        </header>

        {/* --- Add Truck Form --- */}
        <form onSubmit={handleAddTruck} className="space-y-6">
          {/* --- Truck Name Input --- */}
          <div>
            <label
              htmlFor="truckName"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Truck Name / Dock Door
            </label>
            <input
              type="text"
              id="truckName"
              value={newTruckName}
              onChange={(e) => setNewTruckName(e.target.value)}
              placeholder="e.g., 'Truck 123' or 'Door 5'"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              disabled={isSubmitting}
            />
          </div>

          {/* --- Add Stops Section --- */}
          <div className="space-y-4 rounded-lg border border-gray-200 p-4">
            <h3 className="text-lg font-semibold text-gray-700 flex items-center">
              <MapPin className="w-5 h-5 mr-2 text-blue-600" />
              Add Stops
            </h3>

            {/* --- Stop Name Input --- */}
            <div>
              <label
                htmlFor="stopName"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Stop Name
              </label>
              <input
                type="text"
                id="stopName"
                value={currentStopName}
                onChange={(e) => setCurrentStopName(e.target.value)}
                placeholder="e.g., 'Customer A' or 'Stop 1'"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={isSubmitting}
              />
            </div>

            {/* --- Stop Checkboxes --- */}
            <div className="space-y-3 pt-2">
              <label className="flex items-center space-x-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentStopHasKegs}
                  onChange={(e) => setCurrentStopHasKegs(e.target.checked)}
                  className="h-5 w-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                  disabled={isSubmitting}
                />
                <Beer className="w-5 h-5 text-yellow-600" />
                <span className="text-gray-700">Has Kegs</span>
              </label>
              <label className="flex items-center space-x-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentStopHasLayerPallets}
                  onChange={(e) => setCurrentStopHasLayerPallets(e.target.checked)}
                  className="h-5 w-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                  disabled={isSubmitting}
                />
                <Layers className="w-5 h-5 text-green-600" />
                <span className="text-gray-700">Has Layer Pallets</span>
              </label>
            </div>

            {/* --- Add Stop Button --- */}
            <button
              type="button"
              onClick={handleAddStopToList}
              className="w-full flex justify-center items-center px-4 py-2 bg-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-300 focus:outline-none focus:ring-2 focus:ring-gray-400"
              disabled={isSubmitting}
            >
              <Plus className="w-5 h-5 mr-2" />
              Add Stop to Truck
            </button>
          </div>

          {/* --- Pending Stops List --- */}
          {newTruckStops.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium text-gray-600">
                Pending Stops ({newTruckStops.length})
              </h4>
              <ul className="space-y-2 max-h-40 overflow-y-auto pr-2">
                {newTruckStops.map((stop) => (
                  <li
                    key={stop.id}
                    className="flex justify-between items-center p-2 bg-gray-100 rounded-lg"
                  >
                    <span className="text-gray-800">{stop.name}</span>
                    <div className="flex items-center space-x-2">
                      {stop.hasKegs && (
                        <Beer className="w-5 h-5 text-yellow-600" />
                      )}
                      {stop.hasLayerPallets && (
                        <Layers className="w-5 h-5 text-green-600" />
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveStopFromList(stop.id)}
                        className="p-1 text-red-500 hover:text-red-700"
                        aria-label={`Remove stop ${stop.name}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* --- Submit Truck Button --- */}
          <button
            type="submit"
            className="w-full flex justify-center items-center px-4 py-3 bg-blue-600 text-white font-bold rounded-lg shadow-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition duration-150 ease-in-out disabled:bg-gray-400 disabled:cursor-not-allowed"
            disabled={isSubmitting || !isAuthReady}
          >
            {isSubmitting ? (
              <Loader2 className="w-5 h-5 animate-spin mr-2" />
            ) : (
              <Truck className="w-5 h-5 mr-2" />
            )}
            {isSubmitting ? 'Adding...' : 'Add Truck to Dock'}
          </button>
        </form>

        {/* --- Status & Error Messages --- */}
        {!isAuthReady && (
          <div className="mt-4 text-center text-sm text-gray-500 flex items-center justify-center">
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
            Connecting...
          </div>
        )}
        {error && (
          <div className="mt-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
            {error}
          </div>
        )}
      </div>

      {/* --- Truck List Section (Right Side) --- */}
      <div className="w-full lg:w-2/3 p-6 lg:p-8 lg:overflow-y-auto">
        <h2 className="text-2xl font-semibold text-gray-700 mb-4">
          Trucks Currently at Dock
        </h2>

        {isLoading && (
          <div className="flex justify-center items-center h-64">
            <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
          </div>
        )}

        {!isLoading && trucks.length === 0 && (
          <div className="flex flex-col justify-center items-center h-64 text-center bg-gray-50 rounded-lg p-8">
            <Truck className="w-16 h-16 text-gray-400 mb-4" />
            <h3 className="text-xl font-semibold text-gray-600">
              No trucks at the dock.
            </h3>
            <p className="text-gray-500">
              Use the form on the left to add a truck.
            </p>
          </div>
        )}

        {!isLoading && trucks.length > 0 && (
          <div className="space-y-4">
            {trucks.map((truck) => (
              <TruckItem
                key={truck.id}
                truck={truck}
                onRemove={handleRemoveTruck}
                isRemoving={isSubmitting}
              />
            ))}
          </div>
        )}
      </div>

      </div> {/* End of flex-col container */}

      {/* --- Progress Bar Footer --- */}
      <ProgressFooter totalTrucks={45} currentTrucks={trucks.length} isLoading={isLoading} />
    </div>
  );
}

/**
 * A component to render a single truck item.
 */
function TruckItem({ truck, onRemove, isRemoving }) {
  const { id, truckName, stops } = truck;
  const hasStops = stops && stops.length > 0;

  return (
    <div className="bg-white p-4 rounded-lg shadow-md space-y-3">
      {/* --- Truck Header --- */}
      <div className="flex justify-between items-center">
        <span className="font-semibold text-gray-800 text-lg break-words">
          {truckName}
        </span>
        <button
          onClick={() => onRemove(id)}
          className="p-2 text-red-600 hover:text-red-800 hover:bg-red-100 rounded-full transition duration-150 ease-in-out disabled:text-gray-400 disabled:cursor-not-allowed"
          aria-label={`Remove truck ${truckName}`}
          disabled={isRemoving}
        >
          <Trash2 className="w-5 h-5" />
        </button>
      </div>

      {/* --- Stops List --- */}
      <div className="space-y-2">
        <h4 className="text-sm font-bold text-gray-600 uppercase flex items-center">
          <MapPin className="w-4 h-4 mr-1.5" />
          Stops
        </h4>
        {hasStops ? (
          <ul className="space-y-2 pl-2">
            {stops.map((stop, index) => (
              <li
                key={index} // Using index is fine here as the list is read-only
                className="flex justify-between items-center bg-gray-50 p-3 rounded-lg"
              >
                <span className="text-gray-700 font-medium">{stop.name}</span>
                <div className="flex items-center space-x-3">
                  {stop.hasKegs && (
                    <Beer
                      className="w-5 h-5 text-yellow-600"
                      title="Has Kegs"
                    />
                  )}
                  {stop.hasLayerPallets && (
                    <Layers
                      className="w-5 h-5 text-green-600"
                      title="Has Layer Pallets"
                    />
                  )}
                  {!stop.hasKegs && !stop.hasLayerPallets && (
                     <span className="text-xs text-gray-400">No items</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pl-2 text-gray-500 text-sm">
            No stops listed for this truck.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * A fixed footer component to show truck progress.
 */
function ProgressFooter({ totalTrucks, currentTrucks, isLoading }) {
  const percentage = totalTrucks > 0 ? (currentTrucks / totalTrucks) * 100 : 0;

  return (
    <footer className="fixed bottom-0 left-0 right-0 w-full bg-white border-t border-gray-200 p-3 shadow-inner z-10">
      <div className="w-full max-w-6xl mx-auto px-2">
        <div className="flex justify-between items-center mb-1">
          <span className="text-sm font-semibold text-gray-700">Dock Capacity</span>
          <span className="text-sm font-bold text-gray-800">
            {isLoading ? '...' : currentTrucks} / {totalTrucks}
          </span>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-2.5">
          {isLoading ? (
             <div
              className="bg-blue-300 h-2.5 rounded-full animate-pulse"
              style={{ width: '100%' }}
            ></div>
          ) : (
            <div
              className="bg-blue-600 h-2.5 rounded-full transition-all duration-500"
              style={{ width: `${percentage}%` }}
            ></div>
          )}
        </div>
      </div>
    </footer>
  );
}


