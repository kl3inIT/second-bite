// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint, type=warning, deprecated_member_use, deprecated_member_use_from_same_package
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'report_keys_output_body.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// dart format off
T _$identity<T>(T value) => value;

/// @nodoc
mixin _$ReportKeysOutputBody {

/// Every report key, the newest first
 List<ReportKeyBody>? get items;
/// Create a copy of ReportKeysOutputBody
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ReportKeysOutputBodyCopyWith<ReportKeysOutputBody> get copyWith => _$ReportKeysOutputBodyCopyWithImpl<ReportKeysOutputBody>(this as ReportKeysOutputBody, _$identity);

  /// Serializes this ReportKeysOutputBody to a JSON map.
  Map<String, dynamic> toJson();


@override
bool operator ==(Object other) {
  final _this = this as ReportKeysOutputBody;
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ReportKeysOutputBody&&const DeepCollectionEquality().equals(other.items, _this.items));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
  final _this = this as ReportKeysOutputBody;
  return Object.hash(runtimeType,const DeepCollectionEquality().hash(_this.items));
}

@override
String toString() {
  final _this = this as ReportKeysOutputBody;
  return 'ReportKeysOutputBody(items: ${_this.items})';
}


}

/// @nodoc
abstract mixin class $ReportKeysOutputBodyCopyWith<$Res>  {
  factory $ReportKeysOutputBodyCopyWith(ReportKeysOutputBody value, $Res Function(ReportKeysOutputBody) _then) = _$ReportKeysOutputBodyCopyWithImpl;
@useResult
$Res call({
 List<ReportKeyBody>? items
});




}
/// @nodoc
class _$ReportKeysOutputBodyCopyWithImpl<$Res>
    implements $ReportKeysOutputBodyCopyWith<$Res> {
  _$ReportKeysOutputBodyCopyWithImpl(this._self, this._then);

  final ReportKeysOutputBody _self;
  final $Res Function(ReportKeysOutputBody) _then;

/// Create a copy of ReportKeysOutputBody
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? items = freezed,}) {
  return _then(ReportKeysOutputBody(
items: freezed == items ? _self.items : items // ignore: cast_nullable_to_non_nullable
as List<ReportKeyBody>?,
  ));
}

}


/// Adds pattern-matching-related methods to [ReportKeysOutputBody].
extension ReportKeysOutputBodyPatterns on ReportKeysOutputBody {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ReportKeysOutputBody value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ReportKeysOutputBody() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ReportKeysOutputBody value)  $default,){
final _that = this;
switch (_that) {
case _ReportKeysOutputBody():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ReportKeysOutputBody value)?  $default,){
final _that = this;
switch (_that) {
case _ReportKeysOutputBody() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( List<ReportKeyBody>? items)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ReportKeysOutputBody() when $default != null:
return $default(_that.items);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( List<ReportKeyBody>? items)  $default,) {final _that = this;
switch (_that) {
case _ReportKeysOutputBody():
return $default(_that.items);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( List<ReportKeyBody>? items)?  $default,) {final _that = this;
switch (_that) {
case _ReportKeysOutputBody() when $default != null:
return $default(_that.items);case _:
  return null;

}
}

}

/// @nodoc
@JsonSerializable()

class _ReportKeysOutputBody implements ReportKeysOutputBody {
  const _ReportKeysOutputBody({required  List<ReportKeyBody>? items}): _items = items;
  factory _ReportKeysOutputBody.fromJson(Map<String, dynamic> json) => _$ReportKeysOutputBodyFromJson(json);

/// Every report key, the newest first
 final  List<ReportKeyBody>? _items;
/// Every report key, the newest first
@override List<ReportKeyBody>? get items {
  final value = _items;
  if (value == null) return null;
  if (_items is EqualUnmodifiableListView) return _items;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(value);
}


/// Create a copy of ReportKeysOutputBody
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ReportKeysOutputBodyCopyWith<_ReportKeysOutputBody> get copyWith => __$ReportKeysOutputBodyCopyWithImpl<_ReportKeysOutputBody>(this, _$identity);

@override
Map<String, dynamic> toJson() {
  return _$ReportKeysOutputBodyToJson(this, );
}

@override
bool operator ==(Object other) {
    return identical(this, other) || (other.runtimeType == runtimeType&&other is _ReportKeysOutputBody&&const DeepCollectionEquality().equals(other.items, _items));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
    return Object.hash(runtimeType,const DeepCollectionEquality().hash(_items));
}

@override
String toString() {
    return 'ReportKeysOutputBody(items: $items)';
}


}

/// @nodoc
abstract mixin class _$ReportKeysOutputBodyCopyWith<$Res> implements $ReportKeysOutputBodyCopyWith<$Res> {
  factory _$ReportKeysOutputBodyCopyWith(_ReportKeysOutputBody value, $Res Function(_ReportKeysOutputBody) _then) = __$ReportKeysOutputBodyCopyWithImpl;
@override @useResult
$Res call({
 List<ReportKeyBody>? items
});




}
/// @nodoc
class __$ReportKeysOutputBodyCopyWithImpl<$Res>
    implements _$ReportKeysOutputBodyCopyWith<$Res> {
  __$ReportKeysOutputBodyCopyWithImpl(this._self, this._then);

  final _ReportKeysOutputBody _self;
  final $Res Function(_ReportKeysOutputBody) _then;

/// Create a copy of ReportKeysOutputBody
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? items = freezed,}) {
  return _then(_ReportKeysOutputBody(
items: freezed == items ? _self._items : items // ignore: cast_nullable_to_non_nullable
as List<ReportKeyBody>?,
  ));
}


}

// dart format on
