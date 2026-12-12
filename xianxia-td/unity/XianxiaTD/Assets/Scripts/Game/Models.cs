// Resolve modelos: se existir um prefab em Resources/Models (tower_sword, tower_thunder, tower_lotus, tower_cauldron, tower_array,
// enemy_fox, enemy_wolf, enemy_jiangshi, enemy_wraith, enemy_boss) ele substitui o personagem procedural.
// Importe seus .fbx/.glb (glTFast) em Assets/Resources/Models com esses nomes; frente do modelo = +Z, pés em y=0.
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public static class Models
    {
        static Rig Wrap(GameObject prefab, float height)
        {
            var inst = Object.Instantiate(prefab); var rig = new Rig { Root = new GameObject("model") }; inst.transform.SetParent(rig.Root.transform, false);
            var rs = inst.GetComponentsInChildren<Renderer>(); if (rs.Length > 0)
            {
                var b = rs[0].bounds; foreach (var r in rs) b.Encapsulate(r.bounds);
                float k = height / Mathf.Max(0.01f, b.size.y); inst.transform.localScale *= k; var nb = rs[0].bounds; foreach (var r in rs) nb.Encapsulate(r.bounds); inst.transform.position += new Vector3(0, -nb.min.y, 0);
            }
            var anim = inst.GetComponentInChildren<Animator>(); // se tiver Animator, ele cuida da animação
            return rig;
        }
        public static Rig Tower(TowerId id, int level)
        {
            var p = Resources.Load<GameObject>("Models/tower_" + id.ToString().ToLowerInvariant());
            return p != null ? Wrap(p, 1.3f) : Characters.MakeTower(id, level);
        }
        public static Rig Enemy(EnemyId id)
        {
            var p = Resources.Load<GameObject>("Models/enemy_" + id.ToString().ToLowerInvariant());
            return p != null ? Wrap(p, id == EnemyId.Boss ? 2.2f : id == EnemyId.Fox || id == EnemyId.Wolf ? 0.7f : 1.2f) : Characters.MakeEnemy(id);
        }
    }
}
