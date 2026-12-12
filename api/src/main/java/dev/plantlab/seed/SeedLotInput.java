package dev.plantlab.seed;

import java.time.LocalDate;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import dev.plantlab.group.ParentInput;
import dev.plantlab.group.Stratification;

/**
 * Body of {@code PUT /api/seed-lots/{id}}. {@code onHand} is what is in the packet now; for lots
 * counted in seeds the server adds back what has been sown, so later sowings keep taking from it.
 */
public record SeedLotInput(
		@NotBlank @Size(max = 200) String species,
		@Size(max = 200) String scientificName,
		@Size(max = 200) String variety,
		@Pattern(regexp = "purchased|saved|trade|wild|other") String sourceType,
		@Size(max = 200) String source,
		@Size(max = 60) String lotCode,
		LocalDate acquiredOn,
		@Min(1900) @Max(2200) Integer harvestYear,
		@NotNull @DecimalMin("0") @DecimalMax("9999999999") Double onHand,
		@NotNull @Pattern(regexp = "seeds|grams|packets|pods|heads") String unit,
		@DecimalMin("0") @DecimalMax("9999999999") Double lowStockAt,
		@DecimalMin("0") @DecimalMax("100") Double germTestPct,
		LocalDate germTestedOn,
		@Valid Stratification stratification,
		@Size(max = 200) String storage,
		@Valid ParentInput parent1,
		@Valid ParentInput parent2,
		Boolean pelleted,
		Boolean archived,
		@Size(max = 20000) String notes) {

	public SeedLotInput {
		stratification = stratification == null ? Stratification.NONE : stratification;
		pelleted = pelleted != null && pelleted;
		archived = archived != null && archived;
	}

}
