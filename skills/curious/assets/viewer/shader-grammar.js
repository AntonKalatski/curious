// A highlight.js grammar for Unity shaders: ShaderLab (the .shader wrapper) and the HLSL / GLSL
// code inside it, plus .hlsl, .cginc and .compute files. highlight.js has no grammar for either.
//
// ponytail: one flat grammar for both layers; it does not track where a CGPROGRAM block starts
// and ends. Ceiling: a ShaderLab word used as an identifier inside HLSL is colored as a keyword.

const SHADERLAB =
    'Shader Properties SubShader Pass Tags LOD Fallback CustomEditor Category Name UsePass GrabPass Dependency ' +
    'Cull ZWrite ZTest ZClip Blend BlendOp Offset ColorMask AlphaToMask Conservative Stencil Ref ReadMask WriteMask ' +
    'Comp Fail ZFail Lighting Fog Mode Range Color Vector Float Int Integer Cube Rect ' +
    'CGPROGRAM ENDCG CGINCLUDE HLSLPROGRAM ENDHLSL HLSLINCLUDE GLSLPROGRAM ENDGLSL';

const HLSL_KEYWORDS =
    'if else for while do switch case default break continue return discard struct cbuffer tbuffer class interface ' +
    'namespace typedef static const uniform varying attribute extern inline in out inout register packoffset ' +
    'precise nointerpolation noperspective centroid linear sample row_major column_major void technique pass ' +
    'layout precision highp mediump lowp';

const SCALARS = ['float', 'half', 'fixed', 'real', 'double', 'int', 'uint', 'bool', 'min16float', 'min10float', 'min16int'];
const SIZES = [2, 3, 4];
const OTHER_TYPES = [
    'vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'ivec4', 'mat2', 'mat3', 'mat4',
    'sampler', 'sampler1D', 'sampler2D', 'sampler3D', 'samplerCUBE', 'samplerCube', 'sampler2D_float', 'sampler2D_half',
    'SamplerState', 'SamplerComparisonState', 'Texture1D', 'Texture2D', 'Texture3D', 'TextureCube', 'Texture2DArray',
    'TextureCubeArray', 'Texture2DMS', 'RWTexture2D', 'RWTexture3D', 'Buffer', 'StructuredBuffer', 'RWStructuredBuffer',
    'AppendStructuredBuffer', 'ConsumeStructuredBuffer', 'ByteAddressBuffer', 'string',
];

const BUILT_IN =
    'abs acos all any asin atan atan2 ceil clamp clip cos cosh cross ddx ddy degrees determinant distance dot exp exp2 ' +
    'floor fmod frac fwidth isinf isnan length lerp log log10 log2 max min mul normalize pow radians reflect refract ' +
    'round rsqrt saturate sign sin sincos sinh smoothstep sqrt step tan tanh transpose trunc tex2D tex2Dlod tex2Dproj ' +
    'texCUBE mix fract texture ' +
    'UnityObjectToClipPos UnityObjectToWorldNormal UnityObjectToWorldDir UnityWorldSpaceViewDir TRANSFORM_TEX ' +
    'TransformObjectToHClip TransformObjectToWorld TransformObjectToWorldNormal TransformWorldToHClip ' +
    'SAMPLE_TEXTURE2D SAMPLE_TEXTURE2D_LOD TEXTURE2D SAMPLER TEXTURECUBE CBUFFER_START CBUFFER_END ' +
    'UNITY_SETUP_INSTANCE_ID UNITY_TRANSFER_INSTANCE_ID UNITY_VERTEX_INPUT_INSTANCE_ID UNITY_VERTEX_OUTPUT_STEREO ' +
    'UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO UNITY_ACCESS_INSTANCED_PROP ' +
    'UNITY_INSTANCING_BUFFER_START UNITY_INSTANCING_BUFFER_END';

const LITERALS =
    'true false On Off Back Front Always Never Less Greater LEqual GEqual Equal NotEqual Keep Replace Zero One ' +
    'SrcAlpha OneMinusSrcAlpha SrcColor DstColor DstAlpha OneMinusDstAlpha OneMinusSrcColor OneMinusDstColor';

/** Every scalar, its vectors (float3) and its matrices (float4x4), then the types that follow no pattern. */
function hlslTypes()
{
    const types = [];
    for (const scalar of SCALARS)
    {
        types.push(scalar);
        for (const rows of SIZES)
        {
            types.push(`${scalar}${rows}`);
            for (const columns of SIZES)
            {
                types.push(`${scalar}${rows}x${columns}`);
            }
        }
    }
    return types.concat(OTHER_TYPES).join(' ');
}

/** The grammar in the shape highlight.js expects from registerLanguage. */
export function unityShader(hljs)
{
    const preprocessorLine = {   // #pragma, #include, #if
        className: 'meta',
        begin: /^\s*#\s*\w+/,
        end: /$/,
        contains: [hljs.C_LINE_COMMENT_MODE, hljs.QUOTE_STRING_MODE],
    };
    const semantic = { className: 'attr', begin: /:\s*[A-Z][A-Z0-9_]*\b/ };            // : POSITION, : SV_Target
    const propertyAttribute = { className: 'attr', begin: /\[[A-Za-z_][^\]\n]*\]/ };   // [HDR], [Toggle(_X)]

    return {
        name: 'Unity shader (ShaderLab, HLSL)',
        keywords: {
            keyword: `${SHADERLAB} ${HLSL_KEYWORDS}`,
            type: hlslTypes(),
            built_in: BUILT_IN,
            literal: LITERALS,
        },
        contains: [
            hljs.C_LINE_COMMENT_MODE,
            hljs.C_BLOCK_COMMENT_MODE,
            hljs.QUOTE_STRING_MODE,
            hljs.C_NUMBER_MODE,
            preprocessorLine,
            semantic,
            propertyAttribute,
        ],
    };
}
