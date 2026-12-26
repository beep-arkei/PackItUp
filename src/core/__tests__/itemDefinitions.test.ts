import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SIMULATION_STATE,
  convertLegacyOverridesToItemDef,
  deriveRuleCommandHints,
  evaluateItemModelTree,
  evaluateLegacyOverrides,
  generateGiveCommand,
  validateItemDefinitionJson,
  wrapNodeAtPath,
  type ItemModelNode,
} from '../itemDefinitions';

describe('itemDefinitions', () => {
  it('evaluates nested select, range_dispatch, condition, and composite trees', () => {
    const tree: ItemModelNode = {
      type: 'minecraft:select',
      property: 'minecraft:custom_model_data',
      cases: [
        {
          when: 'frostblade',
          model: { type: 'minecraft:model', model: 'minecraft:item/frostblade' },
        },
        {
          when: 'combo',
          model: {
            type: 'minecraft:composite',
            models: [
              { type: 'minecraft:model', model: 'minecraft:item/layer_a' },
              { type: 'minecraft:model', model: 'minecraft:item/layer_b' },
            ],
          },
        },
      ],
      fallback: {
        type: 'minecraft:condition',
        property: 'minecraft:using_item',
        on_true: { type: 'minecraft:model', model: 'minecraft:item/blocking' },
        on_false: {
          type: 'minecraft:range_dispatch',
          property: 'minecraft:damage',
          entries: [
            { threshold: 0.75, model: { type: 'minecraft:model', model: 'minecraft:item/worn_high' } },
            { threshold: 0.25, model: { type: 'minecraft:model', model: 'minecraft:item/worn_low' } },
          ],
          fallback: { type: 'minecraft:model', model: 'minecraft:item/fresh' },
        },
      },
    };

    const frost = evaluateItemModelTree(tree, { ...DEFAULT_SIMULATION_STATE, customModelDataString: 'frostblade' });
    expect(frost.resolvedModels).toEqual(['minecraft:item/frostblade']);
    expect(frost.activePaths.has('root.cases.0.model')).toBe(true);

    const comp = evaluateItemModelTree(tree, { ...DEFAULT_SIMULATION_STATE, customModelDataString: 'combo' });
    expect(comp.resolvedModels).toEqual(['minecraft:item/layer_a', 'minecraft:item/layer_b']);

    const using = evaluateItemModelTree(tree, { ...DEFAULT_SIMULATION_STATE, usingItem: true });
    expect(using.resolvedModels).toEqual(['minecraft:item/blocking']);

    // Unsorted range_dispatch entries still pick highest matching threshold <= value
    const worn = evaluateItemModelTree(tree, { ...DEFAULT_SIMULATION_STATE, damagePercent: 80 });
    expect(worn.resolvedModels).toEqual(['minecraft:item/worn_high']);

    const hints = deriveRuleCommandHints(tree, ['cases', 0, 'model'], DEFAULT_SIMULATION_STATE);
    expect(hints.cmdString).toBe('frostblade');
  });

  it('generates version-appropriate /give commands for 1.21.4+, 1.20.5-1.21.3, and legacy', () => {
    expect(generateGiveCommand('diamond_sword', 46, { cmdString: 'frostblade' }))
      .toBe('/give @p minecraft:diamond_sword[minecraft:custom_model_data={strings:["frostblade"]}]');
    expect(generateGiveCommand('diamond_sword', 46, { cmdFloat: 101 }))
      .toBe('/give @p minecraft:diamond_sword[minecraft:custom_model_data={floats:[101]}]');
    expect(generateGiveCommand('diamond_sword', 46, { damage: 1200 }))
      .toBe('/give @p minecraft:diamond_sword[minecraft:damage=1200]');
    expect(generateGiveCommand('diamond_sword', 34, { cmdFloat: 101 }))
      .toBe('/give @p minecraft:diamond_sword[minecraft:custom_model_data=101]');
    expect(generateGiveCommand('diamond_sword', 15, { cmdFloat: 101 }))
      .toBe('/give @p minecraft:diamond_sword{CustomModelData:101}');
  });

  it('wraps nodes, converts legacy overrides, and evaluates legacy predicates', () => {
    const base: ItemModelNode = { type: 'minecraft:model', model: 'minecraft:item/iron_sword' };
    const wrapped = wrapNodeAtPath(base, [], 'minecraft:condition', 'minecraft:item/alt');
    expect(wrapped.type).toBe('minecraft:condition');
    expect(wrapped.on_true?.model).toBe('minecraft:item/iron_sword');

    const overrides = [
      { predicate: { custom_model_data: 5 }, model: 'minecraft:item/ruby_sword' },
      { predicate: { custom_model_data: 10 }, model: 'minecraft:item/sapphire_sword' },
    ];
    const sim = evaluateLegacyOverrides(overrides, 'minecraft:item/iron_sword', {
      ...DEFAULT_SIMULATION_STATE,
      customModelDataFloat: 10,
    });
    expect(sim.resolvedModel).toBe('minecraft:item/sapphire_sword');
    expect(sim.activeIndex).toBe(1);

    const converted = convertLegacyOverridesToItemDef(overrides, 'minecraft:item/iron_sword');
    expect(converted.model?.type).toBe('minecraft:range_dispatch');
    expect(converted.model?.entries).toHaveLength(2);
  });

  it('validates item definition schemas and flags missing referenced models', () => {
    const known = new Set(['assets/minecraft/models/item/diamond_sword.json']);

    const badRoot = validateItemDefinitionJson('assets/minecraft/items/test.json', '{}', known);
    expect(badRoot.some((i) => i.code === 'invalid-json')).toBe(true);

    const missingRef = validateItemDefinitionJson(
      'assets/minecraft/items/diamond_sword.json',
      JSON.stringify({
        model: { type: 'minecraft:model', model: 'minecraft:item/nonexistent' },
      }),
      known
    );
    expect(missingRef).toHaveLength(1);
    expect(missingRef[0].code).toBe('missing-model');
    expect(missingRef[0].message).toContain('minecraft:item/nonexistent');

    const valid = validateItemDefinitionJson(
      'assets/minecraft/items/diamond_sword.json',
      JSON.stringify({
        model: { type: 'minecraft:model', model: 'minecraft:item/diamond_sword' },
      }),
      known
    );
    expect(valid).toHaveLength(0);
  });
});
