Current timing (XL, 370K stopes):

Stage	Time	Notes
CSV parse + grid build	~1.2 s	Polars reading 444 MB
precompute_rs	~0.4 s	3× sliding window sums
find_best_z_start_rs	~0.05 s	already fast
optimize_all_rs	~1.5 s	DP + 83 MB StopeRecord alloc + serial JSON
Three concrete wins remain:

1. Parallel JSON build in optimize_all_rs — biggest remaining gain (~150ms)

The JSON loop (lines 796–844 in lib.rs) is entirely serial over 370K stopes. Each strip already runs in a Rayon parallel region — we can build each stope's JSON string there and collect Vec<String>, then do one fast serial concatenation:


// current: collect Vec<StopeRecord> → serial JSON loop
// proposed: parallel strips also produce JSON fragments → fast join
let batches: Vec<(Vec<String>, SummaryAccum)> = strips.par_iter().map(|&(zi, yi)| {
    let mut parts = Vec::new();
    let mut accum = SummaryAccum::zero();
    for xi in dp_strip(...) {
        // compute metrics...
        parts.push(build_stope_json(k, &record));  // push_fixed inside
        accum.add(&record);
    }
    (parts, accum)
}).collect();
// then: serial concat (just memcpy) + reduce accums
This moves all push_fixed calls into the parallel region. Serial concatenation at ~50 GB/s memory bandwidth for 259 MB ≈ 5 ms.

2. f32 in sliding_window_sum — ~20-30% on precompute (~100ms)

sliding_window_sum converts all input to f64 (lines 288):


let arr: Vec<f64> = input.iter().map(|&v| v as f64).collect();
This doubles cache pressure for the prefix-sum passes. Keeping f32 throughout:

Halves the working set (9M × 8 → 9M × 4 bytes per array)
SIMD processes twice as many values per register width (AVX2: 8 f32 vs 4 f64)
Grade × density sums over 24 blocks stay well within f32 precision
3. Binary grid cache — biggest user-facing win (~1.2s → ~0.1s per load)

After precompute_rs, save the 5 derived grids as .npy files alongside the CSV:


# after precompute: save
np.save(cache_path("wag"), wag)   # ~35 MB each in float32
...

# on load: check cache first
if cache_exists_and_fresh(csv_path):
    wag, tonnes, gold, waste, avg_den = load_npy_cache(csv_path)
else:
    # full precompute + save cache
Loading 5 × ~35 MB .npy files ≈ 0.1s vs 1.6s for CSV parse + precompute. The cache is invalidated if the CSV's mtime changes.

4. Minor: parallelize precompute_rs final derivation loop

Lines 362–371 derive 5 output grids in a serial loop over ~8.75M elements. Trivially parallelizable with par_iter() / par_chunks_mut. Probably saves ~20-30ms.

Want me to implement any of these? The biggest-bang-for-buck order is: 3 > 1 > 2 > 4