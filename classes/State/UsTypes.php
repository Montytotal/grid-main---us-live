<?php

declare(strict_types=1);

namespace KateMorley\Grid\State;

class UsTypes extends Types
{
    public const FOSSILS = 'fossils';
    public const RENEWABLES = 'renewables';
    public const OTHERS = 'others';

    public const KEYS = [
        self::FOSSILS,
        self::RENEWABLES,
        self::OTHERS,
    ];

    protected const KEY_COMPONENTS = [
        self::FOSSILS => ['coal', 'ccgt', 'ocgt', 'oil'],
        self::RENEWABLES => ['embedded_solar', 'embedded_wind', 'wind', 'hydro', 'biomass'],
        self::OTHERS => ['nuclear', 'other', 'battery'],
    ];
}
