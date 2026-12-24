# Reaction and mixture data

Calculation remains local to the visitor's browser. These tools provide general data interfaces, not a complete database of every mixture and reaction.

## Mixtures

Open **Compounds & properties → Selected compound data → Mixture data**. NRTL needs all seven coefficients for every selected pair. Original UNIFAC needs subgroup counts and every directed main-group interaction in the whole mixture. Input completeness does not establish experimental accuracy.

**Fill missing native pairs** copies a whole eligible NRTL correlation into a blank draft. Partial fits remain unchanged; unresolved conflicting records need explicit selection. **Apply changes** saves the draft. Native database annotations stay outside the numerical input schema. Missing bibliography and temperature validity are not guessed.

When the active engine advertises `prParameterOverrides`, the collapsed **PR interaction overrides** editor accepts a sourced symmetric constant `kij` and a declared temperature interval. It preserves native source conflicts for review. This is a constant correlation, not a temperature-dependent fit.

When `nrtlTemperatureRanges` is enabled, an explicit NRTL pair can include optional `temperatureRangeK: [minimum K, maximum K]`. All seven coefficients keep their native temperature dependence; the range is a source declaration. Unbounded legacy records retain their prior behavior. Metadata is saved in the native file and independently checked after reopening. Actual nonempty streams, column stages and reactor profiles must satisfy declared intervals; unsolved downstream defaults are excluded from the input-temperature check.

**Additional experimental comparisons** shows 560 recorded native comparison rows from 319 measured states. The downloadable records preserve source hashes, exact conditions, uncertainty, numerical exclusions and model settings. Activity-model excess enthalpy and Lee–Kesler stream enthalpy are separate predictions. The records contain out-of-target results; they do not qualify the current browser engine or every mixture. Earlier source-pressure conflicts remain unresolved.

## Reactions

Open **Reactions and sets → Reaction data**. Eight equation drafts cover water–gas shift, methane reforming, methanol/ammonia synthesis, methanation and propylene hydrogenation. They provide stoichiometry and a native formation-data equilibrium method, without measured kinetics or an automatically justified operating interval. Choose a suitable temperature interval, create a reaction set and select it in the reactor.

**Balance equation** uses the chosen participants and their reactant/product sides. It normalizes the base reactant to −1 and refuses ambiguous pathways. Review existing kinetic and specified equilibrium data after changing the equation scale: an equilibrium constant applies to the whole equation; kinetic rate is consumption of the chosen base reactant.

The ΔH°/ΔG° preview uses native ideal-gas formation data at 298.15 K and 101325 Pa, per mole of the written equation. It is not the operating liquid-phase reaction heat. Equipment energy balances use the engine. Unqualified zero formation records do not become usable zeros.

**Import reaction data JSON** uses `{"format":"aura-reaction-data-v1","records":[{"reaction":{...},"source":{"reference":"Publication, dataset or explicit numerical assumption"}}]}`. Each reaction must satisfy the existing kinetic/equilibrium grammar, with complete temperature bounds and qualified thermochemistry. Kinetics needs correctly converted Arrhenius data and reaction orders. Imports are atomic and remain drafts until Apply.

When `reactionTypes` includes `kinetic-expression`, **Add rate-expression reaction** accepts a structured JSON expression tree with SI parameter units and concentration aliases. The model contract publishes the complete schema. Arithmetic, powers and supported mathematical functions can express reversible or adsorption-denominator rates without executing scripts. Rate is base-reactant consumption per reactor volume in mol/(m³·s), with concentrations in mol/m³. Expression/domain errors fail the calculation. Current support is homogeneous vapor/liquid PFR and CSTR; catalyst-mass normalization and interphase heat/mass transfer remain separate work.

`project.provenance.reactionData` retains the reference, original reaction parameters and whether physical parameters were changed. It survives project export/import and browser reload. User references are not independently verified. Compare source pressure, bath gas and catalyst metadata with the case explicitly; these notes do not impose additional engine restrictions.

The NIST cyclopropane-isomerization record is reference-only. Native CycloPropane formation enthalpy is unqualified, so reactor loading is blocked. The library JSON includes incomplete drafts and blocked references; it is not a ready-to-import batch.

## AI access

Static resources: `skills/aura-engineering-skills.json` and `skills/aura-reaction-library.json`. The full local server also offers `/api/ai/reaction-library`; the static release does not host that API. Read the actual browser capability manifest and supply missing data without inventing coefficients, catalyst behavior or process validity.


### Catalyst mass

When the current engine advertises catalytic-expression, the same reaction editor also accepts mol/[kgcat.s] JSON rates with normalization:catalyst-mass and a kinetic dataSource. Supply actual catalystMassKg and catalystDataSource in the reactor; PFR also needs total bed volume and catalystVoidFraction in (0,1). The model multiplies the rate by catalyst mass once. This is a homogeneous reaction-phase rate basis, without interphase transport or industrial kinetic validation. The old volume-rate definition is unchanged. Native CSTR stored derived extent is unavailable and must be verified after real recomputation.
