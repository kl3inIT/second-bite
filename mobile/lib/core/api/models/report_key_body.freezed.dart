// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint, type=warning, deprecated_member_use, deprecated_member_use_from_same_package
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'report_key_body.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// dart format off
T _$identity<T>(T value) => value;

/// @nodoc
mixin _$ReportKeyBody {

 DateTime get createdAt;/// The address or username of the admin who made it; empty once that account is deleted
 String get createdBy; String get id; String get name;/// The key's first eight characters, to tell it apart
 String get prefix;/// When it was last used, to the hour; absent until it is
 DateTime? get lastUsedAt;/// Absent while it works
 DateTime? get revokedAt;
/// Create a copy of ReportKeyBody
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ReportKeyBodyCopyWith<ReportKeyBody> get copyWith => _$ReportKeyBodyCopyWithImpl<ReportKeyBody>(this as ReportKeyBody, _$identity);

  /// Serializes this ReportKeyBody to a JSON map.
  Map<String, dynamic> toJson();


@override
bool operator ==(Object other) {
  final _this = this as ReportKeyBody;
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ReportKeyBody&&(identical(other.createdAt, _this.createdAt) || other.createdAt == _this.createdAt)&&(identical(other.createdBy, _this.createdBy) || other.createdBy == _this.createdBy)&&(identical(other.id, _this.id) || other.id == _this.id)&&(identical(other.name, _this.name) || other.name == _this.name)&&(identical(other.prefix, _this.prefix) || other.prefix == _this.prefix)&&(identical(other.lastUsedAt, _this.lastUsedAt) || other.lastUsedAt == _this.lastUsedAt)&&(identical(other.revokedAt, _this.revokedAt) || other.revokedAt == _this.revokedAt));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
  final _this = this as ReportKeyBody;
  return Object.hash(runtimeType,_this.createdAt,_this.createdBy,_this.id,_this.name,_this.prefix,_this.lastUsedAt,_this.revokedAt);
}

@override
String toString() {
  final _this = this as ReportKeyBody;
  return 'ReportKeyBody(createdAt: ${_this.createdAt}, createdBy: ${_this.createdBy}, id: ${_this.id}, name: ${_this.name}, prefix: ${_this.prefix}, lastUsedAt: ${_this.lastUsedAt}, revokedAt: ${_this.revokedAt})';
}


}

/// @nodoc
abstract mixin class $ReportKeyBodyCopyWith<$Res>  {
  factory $ReportKeyBodyCopyWith(ReportKeyBody value, $Res Function(ReportKeyBody) _then) = _$ReportKeyBodyCopyWithImpl;
@useResult
$Res call({
 DateTime createdAt, String createdBy, String id, String name, String prefix, DateTime? lastUsedAt, DateTime? revokedAt
});




}
/// @nodoc
class _$ReportKeyBodyCopyWithImpl<$Res>
    implements $ReportKeyBodyCopyWith<$Res> {
  _$ReportKeyBodyCopyWithImpl(this._self, this._then);

  final ReportKeyBody _self;
  final $Res Function(ReportKeyBody) _then;

/// Create a copy of ReportKeyBody
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? createdAt = null,Object? createdBy = null,Object? id = null,Object? name = null,Object? prefix = null,Object? lastUsedAt = freezed,Object? revokedAt = freezed,}) {
  return _then(ReportKeyBody(
createdAt: null == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime,createdBy: null == createdBy ? _self.createdBy : createdBy // ignore: cast_nullable_to_non_nullable
as String,id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,prefix: null == prefix ? _self.prefix : prefix // ignore: cast_nullable_to_non_nullable
as String,lastUsedAt: freezed == lastUsedAt ? _self.lastUsedAt : lastUsedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,revokedAt: freezed == revokedAt ? _self.revokedAt : revokedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [ReportKeyBody].
extension ReportKeyBodyPatterns on ReportKeyBody {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ReportKeyBody value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ReportKeyBody() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ReportKeyBody value)  $default,){
final _that = this;
switch (_that) {
case _ReportKeyBody():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ReportKeyBody value)?  $default,){
final _that = this;
switch (_that) {
case _ReportKeyBody() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( DateTime createdAt,  String createdBy,  String id,  String name,  String prefix,  DateTime? lastUsedAt,  DateTime? revokedAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ReportKeyBody() when $default != null:
return $default(_that.createdAt,_that.createdBy,_that.id,_that.name,_that.prefix,_that.lastUsedAt,_that.revokedAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( DateTime createdAt,  String createdBy,  String id,  String name,  String prefix,  DateTime? lastUsedAt,  DateTime? revokedAt)  $default,) {final _that = this;
switch (_that) {
case _ReportKeyBody():
return $default(_that.createdAt,_that.createdBy,_that.id,_that.name,_that.prefix,_that.lastUsedAt,_that.revokedAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( DateTime createdAt,  String createdBy,  String id,  String name,  String prefix,  DateTime? lastUsedAt,  DateTime? revokedAt)?  $default,) {final _that = this;
switch (_that) {
case _ReportKeyBody() when $default != null:
return $default(_that.createdAt,_that.createdBy,_that.id,_that.name,_that.prefix,_that.lastUsedAt,_that.revokedAt);case _:
  return null;

}
}

}

/// @nodoc
@JsonSerializable()

class _ReportKeyBody implements ReportKeyBody {
  const _ReportKeyBody({required this.createdAt, required this.createdBy, required this.id, required this.name, required this.prefix, this.lastUsedAt, this.revokedAt});
  factory _ReportKeyBody.fromJson(Map<String, dynamic> json) => _$ReportKeyBodyFromJson(json);

@override final  DateTime createdAt;
/// The address or username of the admin who made it; empty once that account is deleted
@override final  String createdBy;
@override final  String id;
@override final  String name;
/// The key's first eight characters, to tell it apart
@override final  String prefix;
/// When it was last used, to the hour; absent until it is
@override final  DateTime? lastUsedAt;
/// Absent while it works
@override final  DateTime? revokedAt;

/// Create a copy of ReportKeyBody
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ReportKeyBodyCopyWith<_ReportKeyBody> get copyWith => __$ReportKeyBodyCopyWithImpl<_ReportKeyBody>(this, _$identity);

@override
Map<String, dynamic> toJson() {
  return _$ReportKeyBodyToJson(this, );
}

@override
bool operator ==(Object other) {
    return identical(this, other) || (other.runtimeType == runtimeType&&other is _ReportKeyBody&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.createdBy, createdBy) || other.createdBy == createdBy)&&(identical(other.id, id) || other.id == id)&&(identical(other.name, name) || other.name == name)&&(identical(other.prefix, prefix) || other.prefix == prefix)&&(identical(other.lastUsedAt, lastUsedAt) || other.lastUsedAt == lastUsedAt)&&(identical(other.revokedAt, revokedAt) || other.revokedAt == revokedAt));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
    return Object.hash(runtimeType,createdAt,createdBy,id,name,prefix,lastUsedAt,revokedAt);
}

@override
String toString() {
    return 'ReportKeyBody(createdAt: $createdAt, createdBy: $createdBy, id: $id, name: $name, prefix: $prefix, lastUsedAt: $lastUsedAt, revokedAt: $revokedAt)';
}


}

/// @nodoc
abstract mixin class _$ReportKeyBodyCopyWith<$Res> implements $ReportKeyBodyCopyWith<$Res> {
  factory _$ReportKeyBodyCopyWith(_ReportKeyBody value, $Res Function(_ReportKeyBody) _then) = __$ReportKeyBodyCopyWithImpl;
@override @useResult
$Res call({
 DateTime createdAt, String createdBy, String id, String name, String prefix, DateTime? lastUsedAt, DateTime? revokedAt
});




}
/// @nodoc
class __$ReportKeyBodyCopyWithImpl<$Res>
    implements _$ReportKeyBodyCopyWith<$Res> {
  __$ReportKeyBodyCopyWithImpl(this._self, this._then);

  final _ReportKeyBody _self;
  final $Res Function(_ReportKeyBody) _then;

/// Create a copy of ReportKeyBody
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? createdAt = null,Object? createdBy = null,Object? id = null,Object? name = null,Object? prefix = null,Object? lastUsedAt = freezed,Object? revokedAt = freezed,}) {
  return _then(_ReportKeyBody(
createdAt: null == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime,createdBy: null == createdBy ? _self.createdBy : createdBy // ignore: cast_nullable_to_non_nullable
as String,id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,prefix: null == prefix ? _self.prefix : prefix // ignore: cast_nullable_to_non_nullable
as String,lastUsedAt: freezed == lastUsedAt ? _self.lastUsedAt : lastUsedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,revokedAt: freezed == revokedAt ? _self.revokedAt : revokedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

// dart format on
